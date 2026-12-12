/* PrepNaija bot + Mini App API — JAMB practice (daily quiz leaderboard,
   Mock Pass Stars shop). Single-file Cloudflare Worker, no dependencies.
   Git-connected deploy (see wrangler.toml + BOT_SETUP.md) — never
   hand-paste this code into the dashboard editor (it drifts).

   - Bot: /start /practice /daily /mock (web_app buttons), /leaderboard, /help.
   - API: daily-quiz score + leaderboards, Stars invoice (Mock Pass 50 ⭐),
     entitlements, best mock projection.
   - Identity: Telegram initData HMAC-SHA256 verified with BOT_TOKEN.
   - Storage: KV binding GAME_KV. Degrades gracefully if unbound
     (invoices refused rather than paid-but-lost).
   - Questions are original, in JAMB style — not official past papers.

   Secrets come from the Worker's environment — NEVER from this file:
     BOT_TOKEN       the token BotFather issued
     SETUP_KEY       guards /setup
     WEBHOOK_SECRET  sent by Telegram as X-Telegram-Bot-Api-Secret-Token */

"use strict";

var APP_URL = "https://iambangees.github.io/prepnaija/";

/* Keep in sync with site/helpers.js SHOP — tests assert it. */
var SHOP = {
  mockpass: { item: "mockpass", title: "Mock Pass (30 days)", stars: 50,
    description: "Unlimited full timed mock exams with projected UTME score and weak-topic report for 30 days." }
};
var MOCK_PASS_MS = 30 * 86400000;
var DAILY_MAX = 10;
function scoreSane(score) {
  return Number.isInteger(score) && score >= 0 && score <= DAILY_MAX;
}
function projectionSane(p) {
  return Number.isInteger(p) && p >= 0 && p <= 400;
}

var COMMANDS = [
  { command: "start", description: "Open PrepNaija" },
  { command: "daily", description: "Today's 10-question quiz" },
  { command: "practice", description: "Subject practice with explanations" },
  { command: "mock", description: "Timed mock exam" },
  { command: "leaderboard", description: "Daily Quiz top 10" },
  { command: "help", description: "How it works" }
];

function todayKey(now) {
  return new Date(now == null ? Date.now() : now).toISOString().slice(0, 10);
}
function isDayKey(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }

/* ---------- Telegram Bot API ---------- */
function apiCall(env, method, payload) {
  return fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {})
  }).then(function (r) { return r.json(); }).catch(function (e) {
    return { ok: false, description: String(e) };
  });
}
function sendMessage(env, chatId, text, extra) {
  var payload = { chat_id: chatId, text: text, disable_web_page_preview: true };
  if (extra) for (var k in extra) payload[k] = extra[k];
  return apiCall(env, "sendMessage", payload);
}
function appKeyboard() {
  return { inline_keyboard: [[
    { text: "🎓 Open PrepNaija", web_app: { url: APP_URL } }
  ]] };
}

/* ---------- KV ---------- */
function hasKv(env) {
  return !!(env && env.GAME_KV && typeof env.GAME_KV.get === "function" &&
    typeof env.GAME_KV.put === "function");
}
function kvGet(env, key) {
  if (!hasKv(env)) return Promise.resolve(null);
  return env.GAME_KV.get(key).catch(function () { return null; });
}
function kvPut(env, key, value) {
  if (!hasKv(env)) return Promise.resolve(false);
  return env.GAME_KV.put(key, value).then(function () { return true; })
    .catch(function () { return false; });
}
function kvList(env, prefix) {
  if (!hasKv(env) || typeof env.GAME_KV.list !== "function") return Promise.resolve([]);
  var keys = [];
  function page(cursor) {
    return env.GAME_KV.list({ prefix: prefix, cursor: cursor }).then(function (res) {
      (res.keys || []).forEach(function (k) { keys.push(k.name); });
      if (!res.list_complete && res.cursor) return page(res.cursor);
      return keys;
    }).catch(function () { return keys; });
  }
  return page(undefined);
}

/* ---------- initData validation (HMAC-SHA256, WebCrypto) ---------- */
function hexOf(buf) {
  return Array.from(new Uint8Array(buf)).map(function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
}
function hmacSha256(keyBytes, msg) {
  return crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    .then(function (key) {
      return crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
    });
}
/* Returns {user, authDate} or null. auth_date must be ≤ 1 day old. */
function validateInitData(initData, botToken, nowMs) {
  if (!initData || typeof initData !== "string" || !botToken) return Promise.resolve(null);
  var params;
  try { params = new URLSearchParams(initData); } catch (e) { return Promise.resolve(null); }
  var hash = params.get("hash");
  if (!hash) return Promise.resolve(null);
  var pairs = [];
  params.forEach(function (v, k) { if (k !== "hash") pairs.push(k + "=" + v); });
  pairs.sort();
  var checkString = pairs.join("\n");
  var authDate = parseInt(params.get("auth_date") || "0", 10);
  var now = Math.floor((nowMs == null ? Date.now() : nowMs) / 1000);
  if (!authDate || now - authDate > 86400 || authDate - now > 300) return Promise.resolve(null);
  return hmacSha256(new TextEncoder().encode("WebAppData"), botToken)
    .then(function (secret) { return hmacSha256(new Uint8Array(secret), checkString); })
    .then(function (sig) {
      if (hexOf(sig) !== hash.toLowerCase()) return null;
      var user = null;
      try { user = JSON.parse(params.get("user") || "null"); } catch (e) {}
      if (!user || user.id == null) return null;
      return { user: user, authDate: authDate };
    })
    .catch(function () { return null; });
}
function displayName(user) {
  var n = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  return (n || user.username || "Student").slice(0, 40);
}

/* ---------- daily scores / leaderboard ---------- */
function parseScoreValue(raw) {
  try {
    var v = JSON.parse(raw);
    if (v && Number.isInteger(v.score)) return v;
  } catch (e) {}
  return null;
}
function leaderboardRows(env, prefix) {
  return kvList(env, prefix).then(function (keys) {
    return Promise.all(keys.map(function (key) {
      return kvGet(env, key).then(function (raw) {
        var v = parseScoreValue(raw);
        if (!v) return null;
        return { userId: key.slice(prefix.length), name: v.name || "Student",
          score: v.score, ts: v.ts || 0 };
      });
    }));
  }).then(function (rows) {
    return rows.filter(Boolean).sort(function (a, b) {
      return b.score - a.score || a.ts - b.ts;
    });
  });
}
function submitScore(env, user, score, day) {
  var name = displayName(user);
  var dayKey = "score:" + day + ":" + user.id;
  var bestKey = "best:" + user.id;
  return Promise.all([kvGet(env, dayKey), kvGet(env, bestKey)]).then(function (vals) {
    var prevDay = parseScoreValue(vals[0]);
    var prevBest = parseScoreValue(vals[1]);
    var bestToday = Math.max(prevDay ? prevDay.score : 0, score);
    var bestAll = Math.max(prevBest ? prevBest.score : 0, score);
    var now = Date.now();
    var writes = [kvPut(env, "user:" + user.id, JSON.stringify({ name: name, ts: now }))];
    if (!prevDay || score > prevDay.score) {
      writes.push(kvPut(env, dayKey, JSON.stringify({ score: score, name: name, ts: now })));
    }
    if (!prevBest || score > prevBest.score) {
      writes.push(kvPut(env, bestKey, JSON.stringify({ score: score, name: name, ts: now })));
    }
    return Promise.all(writes).then(function () {
      return leaderboardRows(env, "score:" + day + ":").then(function (rows) {
        var rank = null;
        for (var i = 0; i < rows.length; i++) {
          if (String(rows[i].userId) === String(user.id)) { rank = i + 1; break; }
        }
        return { rank: rank, bestToday: bestToday, bestAll: bestAll, top: rows.slice(0, 10) };
      });
    });
  });
}
function submitMockResult(env, user, projection) {
  var key = "mock:" + user.id;
  return kvGet(env, key).then(function (raw) {
    var prev = parseScoreValue(raw);
    var best = Math.max(prev ? prev.score : 0, projection);
    var write = (!prev || projection > prev.score)
      ? kvPut(env, key, JSON.stringify({ score: projection, name: displayName(user), ts: Date.now() }))
      : Promise.resolve(true);
    return write.then(function () { return { bestProjection: best }; });
  });
}

/* ---------- entitlements: Mock Pass expiry timestamp ---------- */
function getEntitlements(env, userId) {
  return kvGet(env, "ent:" + userId + ":mockpass").then(function (raw) {
    var until = parseInt(raw || "0", 10) || 0;
    return { mockPassUntil: until, mockPassActive: until > Date.now() };
  });
}
function grantEntitlement(env, userId, item, nowMs) {
  if (item !== "mockpass") return getEntitlements(env, userId);
  var now = nowMs == null ? Date.now() : nowMs;
  return kvGet(env, "ent:" + userId + ":mockpass").then(function (raw) {
    var current = parseInt(raw || "0", 10) || 0;
    var until = Math.max(current, now) + MOCK_PASS_MS;
    return kvPut(env, "ent:" + userId + ":mockpass", String(until))
      .then(function () { return getEntitlements(env, userId); });
  });
}

/* ---------- invoices ---------- */
function invoicePayload(userId, item, nonce) {
  return "v1:" + userId + ":" + item + ":" + nonce;
}
function parseInvoicePayload(payload) {
  var m = /^v1:(\d+):(mockpass):([A-Za-z0-9_-]+)$/.exec(payload || "");
  if (!m) return null;
  return { userId: m[1], item: m[2], nonce: m[3] };
}
function createInvoice(env, user, item) {
  var spec = SHOP[item];
  var nonce = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  return apiCall(env, "createInvoiceLink", {
    title: "PrepNaija — " + spec.title,
    description: spec.description,
    payload: invoicePayload(user.id, item, nonce),
    currency: "XTR",
    prices: [{ label: spec.title, amount: spec.stars }]
  });
}

/* ---------- bot updates ---------- */
var WELCOME =
  "🎓 Welcome to PrepNaija!\n\n" +
  "JAMB practice that actually teaches: a 10-question Daily Quiz (same set for everyone), " +
  "free subject practice with explanations, and timed mock exams with a projected UTME score /400.\n\n" +
  "Questions are original, written in JAMB style — not official past papers.\n\n" +
  "Tap to start:";
var HELP =
  "🎓 How PrepNaija works\n\n" +
  "• /daily — today's 10-question quiz, same for everyone (UTC), with explanations + leaderboard\n" +
  "• /practice — free subject practice (English, Maths, Biology, Government), untimed\n" +
  "• /mock — timed mock exam; free mini-mock for everyone, Full Mock with the Mock Pass\n" +
  "• /leaderboard — today's Daily Quiz top 10\n" +
  "• Mock Pass: 50 ⭐ for 30 days of unlimited full mocks (in-app shop)\n\n" +
  "Original JAMB-style questions — not official JAMB past papers, no JAMB affiliation. " +
  "Stars buy the Mock Pass only; no prizes.";

function handleMessage(env, msg) {
  var chatId = msg.chat && msg.chat.id;
  var text = (msg.text || "").trim();
  var cmd = text.split(/\s+/)[0].split("@")[0].toLowerCase();
  if (cmd === "/start" || cmd === "/daily" || cmd === "/practice" || cmd === "/mock") {
    return sendMessage(env, chatId, WELCOME, { reply_markup: appKeyboard() });
  }
  if (cmd === "/help") {
    return sendMessage(env, chatId, HELP, { reply_markup: appKeyboard() });
  }
  if (cmd === "/leaderboard") {
    if (!hasKv(env)) {
      return sendMessage(env, chatId, "Leaderboard is unavailable right now — practice still works 🎓",
        { reply_markup: appKeyboard() });
    }
    var day = todayKey();
    return leaderboardRows(env, "score:" + day + ":").then(function (rows) {
      var lines = ["🏆 PrepNaija Daily Quiz — today (" + day + " UTC)"];
      if (!rows.length) lines.push("\nNo scores yet today. Be the first 🎓");
      rows.slice(0, 10).forEach(function (r, i) {
        var medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : (i + 1) + ".";
        lines.push(medal + " " + r.name + " — " + r.score + "/" + DAILY_MAX);
      });
      return sendMessage(env, chatId, lines.join("\n"), { reply_markup: appKeyboard() });
    });
  }
  return sendMessage(env, chatId, "🎓 Tap below to open PrepNaija, or /help for how it works.",
    { reply_markup: appKeyboard() });
}

function handleSuccessfulPayment(env, msg) {
  var pay = msg.successful_payment || {};
  var parsed = parseInvoicePayload(pay.invoice_payload);
  var chatId = msg.chat && msg.chat.id;
  if (!parsed || String(msg.from && msg.from.id) !== parsed.userId || pay.currency !== "XTR") {
    return Promise.resolve(null);
  }
  var chargeId = pay.telegram_payment_charge_id || "";
  var dedupeKey = "pay:" + chargeId;
  return kvGet(env, dedupeKey).then(function (seen) {
    if (seen) return null; // already granted — Telegram retries webhooks
    return kvPut(env, dedupeKey, "1").then(function () {
      return grantEntitlement(env, parsed.userId, parsed.item);
    }).then(function (ent) {
      return sendMessage(env, chatId,
        "⭐ Payment received (" + (pay.total_amount || SHOP[parsed.item].stars) + " Stars). " +
        "🌟 Mock Pass active until " + new Date(ent.mockPassUntil).toDateString() +
        " — unlimited full mocks. Go smash one!",
        { reply_markup: appKeyboard() });
    });
  });
}

function handleUpdate(update, env) {
  if (update.pre_checkout_query) {
    var q = update.pre_checkout_query;
    var parsed = parseInvoicePayload(q.invoice_payload);
    var ok = !!parsed && String(q.from && q.from.id) === parsed.userId &&
      q.currency === "XTR" && q.total_amount === SHOP[parsed.item].stars;
    return apiCall(env, "answerPreCheckoutQuery", ok
      ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false,
          error_message: "That item couldn't be verified. Please try again from the shop." });
  }
  var msg = update.message;
  if (!msg) return Promise.resolve(null);
  if (msg.successful_payment) return handleSuccessfulPayment(env, msg);
  return handleMessage(env, msg);
}

/* ---------- HTTP ---------- */
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };
}
function jsonResponse(body, status) {
  var headers = corsHeaders();
  headers["Content-Type"] = "application/json; charset=utf-8";
  return new Response(JSON.stringify(body), { status: status || 200, headers: headers });
}
function textResponse(body, status) {
  return new Response(body, { status: status || 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
function readJson(request) {
  return request.json().catch(function () { return null; });
}
function invoiceReply(res) {
  if (res && res.ok && res.result) return jsonResponse({ ok: true, link: res.result });
  return jsonResponse({ ok: false, error: (res && res.description) || "invoice failed" }, 502);
}

function handleApi(request, env, url) {
  var path = url.pathname;

  if (path === "/api/leaderboard" && request.method === "GET") {
    if (!hasKv(env)) return Promise.resolve(jsonResponse({ ok: false, error: "leaderboard unavailable" }, 503));
    var prefix = url.searchParams.get("all") === "1"
      ? "best:"
      : "score:" + (isDayKey(url.searchParams.get("day")) ? url.searchParams.get("day") : todayKey()) + ":";
    return leaderboardRows(env, prefix).then(function (rows) {
      return jsonResponse({ ok: true, rows: rows.slice(0, 10) });
    });
  }

  if (path === "/api/entitlements" && request.method === "GET") {
    return validateInitData(url.searchParams.get("initData") || "", env.BOT_TOKEN).then(function (auth) {
      if (!auth) return jsonResponse({ ok: false, error: "invalid initData" }, 401);
      if (!hasKv(env)) return jsonResponse({ ok: false, error: "shop unavailable" }, 503);
      return getEntitlements(env, auth.user.id).then(function (ent) {
        return jsonResponse({ ok: true, mockPassUntil: ent.mockPassUntil,
          mockPassActive: ent.mockPassActive });
      });
    });
  }

  if (request.method !== "POST") {
    return Promise.resolve(jsonResponse({ ok: false, error: "not found" }, 404));
  }
  return readJson(request).then(function (body) {
    if (!body) return jsonResponse({ ok: false, error: "bad json" }, 400);
    return validateInitData(body.initData || "", env.BOT_TOKEN).then(function (auth) {
      if (!auth) return jsonResponse({ ok: false, error: "invalid initData" }, 401);
      var user = auth.user;

      if (path === "/api/score") {
        if (!hasKv(env)) return jsonResponse({ ok: false, error: "leaderboard unavailable" }, 503);
        var day = isDayKey(body.day) ? body.day : todayKey();
        var yesterday = todayKey(Date.now() - 86400000);
        if (day !== todayKey() && day !== yesterday) {
          return jsonResponse({ ok: false, error: "stale day" }, 400);
        }
        if (!scoreSane(body.score)) {
          return jsonResponse({ ok: false, error: "score out of range" }, 400);
        }
        return submitScore(env, user, body.score, day).then(function (res) {
          return jsonResponse({ ok: true, rank: res.rank, bestToday: res.bestToday,
            bestAll: res.bestAll, top: res.top });
        });
      }

      if (path === "/api/mock-result") {
        if (!hasKv(env)) return jsonResponse({ ok: false, error: "unavailable" }, 503);
        if (!projectionSane(body.projection)) {
          return jsonResponse({ ok: false, error: "projection out of range" }, 400);
        }
        return submitMockResult(env, user, body.projection).then(function (res) {
          return jsonResponse({ ok: true, bestProjection: res.bestProjection });
        });
      }

      if (path === "/api/invoice") {
        if (!SHOP[body.item]) return jsonResponse({ ok: false, error: "unknown item" }, 400);
        if (!hasKv(env)) return jsonResponse({ ok: false, error: "shop unavailable" }, 503);
        return createInvoice(env, user, body.item).then(invoiceReply);
      }

      return jsonResponse({ ok: false, error: "not found" }, 404);
    });
  });
}

function handleSetup(request, env) {
  var url = new URL(request.url);
  if (!env.SETUP_KEY || url.searchParams.get("key") !== env.SETUP_KEY) {
    return Promise.resolve(textResponse("Forbidden — wrong or missing setup key.", 403));
  }
  if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) {
    return Promise.resolve(textResponse(
      "BOT_TOKEN or WEBHOOK_SECRET secret is not set on this Worker yet — add them in Cloudflare, then open this URL again.", 500));
  }
  var hookUrl = url.origin + "/webhook";
  return apiCall(env, "setWebhook", {
      url: hookUrl,
      secret_token: env.WEBHOOK_SECRET,
      allowed_updates: ["message", "pre_checkout_query"]
    })
    .then(function (wh) {
      return apiCall(env, "setMyCommands", { commands: COMMANDS }).then(function (cmds) {
        return textResponse(
          "PrepNaija bot setup complete.\n" +
          "Webhook → " + hookUrl + " : " + (wh.ok ? "ok" : "FAILED (" + (wh.description || "unknown error") + ")") + "\n" +
          "Commands registered: " + (cmds.ok ? "ok" : "FAILED (" + (cmds.description || "unknown error") + ")") + "\n" +
          "KV bound: " + (hasKv(env) ? "yes" : "NO — bind GAME_KV or scores/shop can't work") + "\n" +
          "Now open the bot in Telegram and send /start.", 200);
      });
    });
}

function handleFetch(request, env) {
  var url = new URL(request.url);
  if (request.method === "OPTIONS" && url.pathname.indexOf("/api/") === 0) {
    return Promise.resolve(new Response(null, { status: 204, headers: corsHeaders() }));
  }
  if (url.pathname === "/setup") return handleSetup(request, env);
  if (url.pathname.indexOf("/api/") === 0) return handleApi(request, env, url);
  if (url.pathname === "/webhook" || url.pathname.indexOf("/webhook/") === 0) {
    var secret = url.pathname === "/webhook"
      ? request.headers.get("x-telegram-bot-api-secret-token")
      : url.pathname.slice("/webhook/".length);
    if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return Promise.resolve(textResponse("Not found", 404));
    }
    return request.json().then(function (update) {
      return handleUpdate(update, env).then(function () { return textResponse("ok", 200); });
    }).catch(function () { return textResponse("Bad update", 400); });
  }
  if (url.pathname === "/") {
    return Promise.resolve(textResponse(
      "PrepNaija bot is running. Open Telegram and send it /start.", 200));
  }
  return Promise.resolve(textResponse("Not found", 404));
}

var worker = { fetch: handleFetch };
/* Exposed for the Node tests in bot/test-bot.js — ignored by Cloudflare. */
worker._test = {
  handleUpdate: handleUpdate,
  handleFetch: handleFetch,
  validateInitData: validateInitData,
  invoicePayload: invoicePayload,
  parseInvoicePayload: parseInvoicePayload,
  grantEntitlement: grantEntitlement,
  getEntitlements: getEntitlements,
  submitScore: submitScore,
  submitMockResult: submitMockResult,
  leaderboardRows: leaderboardRows,
  scoreSane: scoreSane,
  projectionSane: projectionSane,
  SHOP: SHOP,
  hasKv: hasKv
};
export default worker;
