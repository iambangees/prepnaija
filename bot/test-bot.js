/* PrepNaija bot — Node tests for bot/worker.js.
   Worker loaded into a vm with mocked fetch (Telegram calls recorded) and an
   in-memory KV mock. initData is signed for real (HMAC-SHA256) with a fake
   token. No network, no real token. Run: node bot/test-bot.js */
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const nodeCrypto = require("crypto");
const helpers = require("../site/helpers.js");

let src = fs.readFileSync(path.join(__dirname, "worker.js"), "utf8");
if (!src.includes("export default worker;")) { console.error("worker.js export line not found"); process.exit(2); }
src = src.replace("export default worker;", "module.exports = worker;");

const calls = [];
function mockFetch(url, opts) {
  url = String(url);
  if (url.startsWith("https://api.telegram.org/")) {
    const method = url.split("/").pop();
    const payload = opts && opts.body ? JSON.parse(opts.body) : {};
    calls.push({ method: method, payload: payload });
    const result = method === "createInvoiceLink" ? "https://t.me/$invoice_test_link" : true;
    return Promise.resolve(new Response(JSON.stringify({ ok: true, result: result }),
      { headers: { "Content-Type": "application/json" } }));
  }
  return Promise.reject(new Error("unexpected fetch: " + url));
}

const sandbox = {
  module: { exports: {} }, console: console, URL: URL, URLSearchParams: URLSearchParams,
  Response: Response, Request: Request, fetch: mockFetch,
  crypto: nodeCrypto.webcrypto, TextEncoder: TextEncoder
};
sandbox.exports = sandbox.module.exports;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: "worker.js" });
const worker = sandbox.module.exports;
const T = worker._test;

function makeKv() {
  const store = new Map();
  return {
    store: store,
    get: (k) => Promise.resolve(store.has(k) ? store.get(k) : null),
    put: (k, v) => { store.set(k, String(v)); return Promise.resolve(); },
    delete: (k) => { store.delete(k); return Promise.resolve(); },
    list: (opts) => {
      const prefix = (opts && opts.prefix) || "";
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name: name }));
      return Promise.resolve({ keys: keys, list_complete: true });
    }
  };
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; } else { fail++; console.log("FAIL: " + name + (extra ? " :: " + extra : "")); }
}
function reset() { calls.length = 0; }
function lastPayload(method) {
  const c = calls.filter((x) => x.method === method);
  return c.length ? c[c.length - 1].payload : null;
}
function msg(chatId, text, from) {
  return { update_id: 1, message: { message_id: 1, chat: { id: chatId },
    from: from || { id: 42, username: "ada", first_name: "Ada" }, text: text } };
}
function freshEnv() {
  return { BOT_TOKEN: "fake-token", SETUP_KEY: "setupkey",
    WEBHOOK_SECRET: "hooksecret", GAME_KV: makeKv() };
}
function today() { return new Date().toISOString().slice(0, 10); }
function signInitData(user, authDate, token) {
  const fields = {
    auth_date: String(authDate),
    query_id: "AAEtest",
    user: JSON.stringify(user)
  };
  const check = Object.keys(fields).sort().map((k) => k + "=" + fields[k]).join("\n");
  const secret = nodeCrypto.createHmac("sha256", "WebAppData").update(token || "fake-token").digest();
  const hash = nodeCrypto.createHmac("sha256", secret).update(check).digest("hex");
  const params = new URLSearchParams(fields);
  params.set("hash", hash);
  return params.toString();
}
const nowSec = () => Math.floor(Date.now() / 1000);
const ada = { id: 42, first_name: "Ada", username: "ada" };

function apiReq(env, method, pathQ, body) {
  return worker.fetch(new Request("https://prepnaija-bot.example" + pathQ, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  }), env);
}

(async function () {
  /* SHOP sync with helpers */
  ok("SHOP in sync with helpers (mockpass 50)",
    T.SHOP.mockpass.stars === helpers.SHOP.mockpass.stars && T.SHOP.mockpass.stars === 50);
  ok("scoreSane cap 10", T.scoreSane(10) && !T.scoreSane(11) && !T.scoreSane(-1) && !T.scoreSane(5.5));
  ok("projectionSane cap 400", T.projectionSane(400) && !T.projectionSane(401));

  /* initData validation */
  let env = freshEnv();
  const good = signInitData(ada, nowSec());
  ok("valid initData accepted", !!(await T.validateInitData(good, "fake-token")));
  ok("tampered initData rejected",
    !(await T.validateInitData(good.replace("Ada", "Eve"), "fake-token")));
  ok("stale initData rejected",
    !(await T.validateInitData(signInitData(ada, nowSec() - 90000), "fake-token")));
  ok("wrong token rejected", !(await T.validateInitData(good, "other-token")));

  /* /start welcome + web_app button */
  reset();
  await T.handleUpdate(msg(1, "/start"), env);
  let p = lastPayload("sendMessage");
  ok("/start welcome mentions daily quiz + honest labelling",
    /Daily Quiz/.test(p.text) && /not official past papers/.test(p.text));
  ok("/start has web_app button to Pages URL",
    p.reply_markup.inline_keyboard[0][0].web_app.url === "https://iambangees.github.io/prepnaija/");
  for (const cmd of ["/daily", "/practice", "/mock", "/help"]) {
    reset();
    await T.handleUpdate(msg(1, cmd), env);
    ok(cmd + " replies with app button", !!lastPayload("sendMessage"));
  }

  /* score submit + rank + leaderboard */
  let r = await apiReq(env, "POST", "/api/score", { initData: good, score: 8, day: today() });
  let j = await r.json();
  ok("score submit ok rank 1", r.status === 200 && j.ok && j.rank === 1 && j.bestToday === 8);
  r = await apiReq(env, "POST", "/api/score", { initData: good, score: 11, day: today() });
  ok("absurd score rejected", r.status === 400);
  r = await apiReq(env, "POST", "/api/score", { initData: good, score: 9, day: "2020-01-01" });
  ok("stale day rejected", r.status === 400);
  r = await apiReq(env, "POST", "/api/score", { initData: "garbage", score: 5, day: today() });
  ok("bad initData 401", r.status === 401);
  r = await apiReq(env, "GET", "/api/leaderboard?day=" + today());
  j = await r.json();
  ok("leaderboard today has Ada 8", j.ok && j.rows.length === 1 && j.rows[0].score === 8);
  ok("leaderboard CORS header", r.headers.get("Access-Control-Allow-Origin") === "*");
  reset();
  await T.handleUpdate(msg(1, "/leaderboard"), env);
  ok("/leaderboard lists Ada", /Ada — 8\/10/.test(lastPayload("sendMessage").text));

  /* mock result */
  r = await apiReq(env, "POST", "/api/mock-result", { initData: good, projection: 287 });
  j = await r.json();
  ok("mock-result stored", j.ok && j.bestProjection === 287);
  r = await apiReq(env, "POST", "/api/mock-result", { initData: good, projection: 999 });
  ok("absurd projection rejected", r.status === 400);

  /* invoice shape */
  reset();
  r = await apiReq(env, "POST", "/api/invoice", { initData: good, item: "mockpass" });
  j = await r.json();
  ok("invoice returns link", r.status === 200 && j.ok && !!j.link);
  p = lastPayload("createInvoiceLink");
  ok("invoice is XTR 50", p.currency === "XTR" && p.prices[0].amount === 50);
  ok("invoice payload parses", !!T.parseInvoicePayload(p.payload) &&
    T.parseInvoicePayload(p.payload).item === "mockpass");
  r = await apiReq(env, "POST", "/api/invoice", { initData: good, item: "revive" });
  ok("unknown item rejected", r.status === 400);

  /* pre-checkout + payment grant + dedupe + expiry */
  const payload = T.invoicePayload(42, "mockpass", "nonce1");
  reset();
  await T.handleUpdate({ pre_checkout_query: { id: "q1", from: { id: 42 },
    currency: "XTR", total_amount: 50, invoice_payload: payload } }, env);
  ok("pre-checkout accepted", lastPayload("answerPreCheckoutQuery").ok === true);
  reset();
  await T.handleUpdate({ pre_checkout_query: { id: "q2", from: { id: 42 },
    currency: "XTR", total_amount: 10, invoice_payload: payload } }, env);
  ok("pre-checkout wrong amount rejected", lastPayload("answerPreCheckoutQuery").ok === false);

  const payMsg = { update_id: 2, message: { message_id: 2, chat: { id: 1 },
    from: { id: 42, first_name: "Ada" },
    successful_payment: { currency: "XTR", total_amount: 50,
      invoice_payload: payload, telegram_payment_charge_id: "charge-1" } } };
  const before = Date.now();
  await T.handleUpdate(payMsg, env);
  let ent = await T.getEntitlements(env, 42);
  ok("payment grants Mock Pass ~30 days",
    ent.mockPassActive && ent.mockPassUntil >= before + 29 * 86400000 &&
    ent.mockPassUntil <= Date.now() + 31 * 86400000);
  const firstUntil = ent.mockPassUntil;
  await T.handleUpdate(payMsg, env); // Telegram retry, same charge id
  ent = await T.getEntitlements(env, 42);
  ok("duplicate charge deduped (no double grant)", ent.mockPassUntil === firstUntil);
  // second real purchase extends from current expiry
  const payMsg2 = JSON.parse(JSON.stringify(payMsg));
  payMsg2.message.successful_payment.telegram_payment_charge_id = "charge-2";
  await T.handleUpdate(payMsg2, env);
  ent = await T.getEntitlements(env, 42);
  ok("second purchase extends +30 days", ent.mockPassUntil >= firstUntil + 29 * 86400000);

  /* entitlements API */
  r = await apiReq(env, "GET", "/api/entitlements?initData=" + encodeURIComponent(good));
  j = await r.json();
  ok("entitlements API reports active pass", j.ok && j.mockPassActive === true);

  /* webhook secret + setup */
  r = await worker.fetch(new Request("https://prepnaija-bot.example/webhook", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(msg(1, "/start")) }), env);
  ok("webhook without secret 404", r.status === 404);
  reset();
  r = await worker.fetch(new Request("https://prepnaija-bot.example/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": "hooksecret" },
    body: JSON.stringify(msg(1, "/start")) }), env);
  ok("webhook with secret ok", r.status === 200 && !!lastPayload("sendMessage"));
  r = await worker.fetch(new Request("https://prepnaija-bot.example/setup?key=wrong"), env);
  ok("/setup wrong key 403", r.status === 403);
  reset();
  r = await worker.fetch(new Request("https://prepnaija-bot.example/setup?key=setupkey"), env);
  const setupText = await r.text();
  ok("/setup registers webhook+commands",
    r.status === 200 && /Webhook .* ok/.test(setupText) && /KV bound: yes/.test(setupText));
  ok("setWebhook used secret_token", lastPayload("setWebhook").secret_token === "hooksecret");
  const cmds = lastPayload("setMyCommands").commands.map((c) => c.command);
  ok("commands registered", ["start", "daily", "practice", "mock", "leaderboard", "help"]
    .every((c) => cmds.includes(c)));

  /* KV-absent degradation */
  const noKv = { BOT_TOKEN: "fake-token", SETUP_KEY: "k", WEBHOOK_SECRET: "s" };
  r = await apiReq(noKv, "POST", "/api/invoice", { initData: good, item: "mockpass" });
  ok("KV-absent invoice refused", r.status === 503);
  r = await apiReq(noKv, "GET", "/api/leaderboard?day=" + today());
  ok("KV-absent leaderboard 503", r.status === 503);
  reset();
  await T.handleUpdate(msg(1, "/leaderboard"), noKv);
  ok("KV-absent /leaderboard degrades politely",
    /unavailable/.test(lastPayload("sendMessage").text));

  /* root */
  r = await worker.fetch(new Request("https://prepnaija-bot.example/"), env);
  ok("root text", /PrepNaija bot is running/.test(await r.text()));

  console.log("\n" + pass + "/" + (pass + fail) + " bot checks passed");
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
