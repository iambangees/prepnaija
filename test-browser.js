/* PrepNaija — headless browser checks.
   Serves site/ locally + a mock Worker API, drives the real app:
   home counts → daily quiz (answer + explanation) → results → practice →
   mini-mock timer + results → shop Telegram-only state outside Telegram.
   Run: node test-browser.js */
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require("/home/hatch/workspace/demo-video/node_modules/puppeteer");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function log(name, ok, extra) {
  results.push([name, ok]);
  console.log((ok ? "PASS" : "FAIL") + " — " + name + (extra ? " :: " + extra : ""));
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".css": "text/css" };
const siteDir = path.join(__dirname, "site");
const siteServer = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  fs.readFile(path.join(siteDir, p), (err, data) => {
    if (err) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(data);
  });
});
const apiServer = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type" });
  if (req.method === "OPTIONS") { res.end("{}"); return; }
  if (req.url.startsWith("/api/leaderboard")) {
    res.end(JSON.stringify({ ok: true, rows: [
      { userId: "1", name: "Ada", score: 9, ts: 1 },
      { userId: "2", name: "Tunde", score: 7, ts: 2 } ] }));
    return;
  }
  res.end(JSON.stringify({ ok: true }));
});

(async function () {
  await new Promise((r) => siteServer.listen(0, r));
  await new Promise((r) => apiServer.listen(0, r));
  const sitePort = siteServer.address().port;
  const apiPort = apiServer.address().port;
  const url = "http://127.0.0.1:" + sitePort + "/?api=http://127.0.0.1:" + apiPort;

  const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", async (d) => { await d.accept(); });
  // Sandbox egress can't reach telegram.org CDN; abort external requests
  // (the app must work without the Telegram script — that's the point).
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (req.url().startsWith("http://127.0.0.1")) req.continue();
    else req.respond({ status: 200, contentType: "text/javascript", body: "" });
  });

  await page.goto(url, { waitUntil: "networkidle0" });
  await sleep(400);
  const homeText = await page.evaluate(() => document.body.innerText);
  log("home renders title + honest labelling",
    /PrepNaija/.test(homeText) && /not official JAMB past papers/.test(homeText));
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll(".subjectCard")].map((c) => c.innerText));
  log("4 subject cards with counts", cards.length === 4 &&
    cards.every((c) => /\d+ questions/.test(c)), cards.join(" | ").replace(/\n/g, " "));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-home.png") });

  /* icon system: zero emoji UI, custom SVGs everywhere */
  const iconScan = await page.evaluate(() => {
    const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B50\u23F1]/u;
    return {
      emoji: EMOJI.test(document.body.innerText),
      svgs: document.querySelectorAll("svg.ic").length,
      subjectTiles: [...document.querySelectorAll(".subjectCard .icon svg.ic")].length,
      flame: !!document.querySelector(".streakBar .flame svg.ic"),
      menu: !!document.querySelector("#menuBtn svg.ic")
    };
  });
  log("zero emoji in rendered UI", !iconScan.emoji);
  log("custom SVG icons render (subjects, flame, menu)",
    iconScan.svgs >= 15 && iconScan.subjectTiles === 4 && iconScan.flame && iconScan.menu,
    JSON.stringify(iconScan));

  /* daily quiz: answer Q1, explanation shows */
  await page.click("#dailyBtn");
  await sleep(300);
  let t = await page.evaluate(() => document.getElementById("runnerCount").textContent);
  log("daily quiz starts 1/10", t.trim() === "1 / 10", t);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-quiz.png") });
  await page.click("[data-opt='0']");
  await sleep(300);
  const explain = await page.evaluate(() => {
    const e = document.getElementById("runnerExplain");
    return { visible: !e.classList.contains("hidden"), text: e.innerText };
  });
  log("explanation shows after answering", explain.visible && explain.text.length > 20,
    explain.text.slice(0, 60));
  const marks = await page.evaluate(() => ({
    explainIcon: !!document.querySelector("#runnerExplain svg.ic"),
    optMark: !!document.querySelector(".opt .mark svg.ic")
  }));
  log("answer check/x SVG marks render", marks.explainIcon && marks.optMark,
    JSON.stringify(marks));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-explanation.png") });

  /* finish the daily */
  for (let i = 0; i < 9; i++) {
    await page.click("#runnerNextBtn");
    await sleep(120);
    await page.click("[data-opt='1']");
    await sleep(120);
  }
  await page.click("#runnerFinishBtn");
  await sleep(400);
  t = await page.evaluate(() => document.getElementById("resultsScore").textContent);
  log("daily results score /10", /\/ 10/.test(t), t);
  const note = await page.evaluate(() => document.getElementById("dailySubmitNote").textContent);
  log("outside Telegram: honest leaderboard note", /Telegram/.test(note), note);

  /* practice flow */
  await page.evaluate(() => document.querySelector("[data-home]").click());
  await sleep(300);
  await page.click("[data-subject='biology']");
  await sleep(300);
  const chips = await page.evaluate(() =>
    document.querySelectorAll("#topicChips .chip").length);
  log("practice topic chips render", chips >= 7, chips + " chips");
  await page.click("#practiceStartBtn");
  await sleep(300);
  t = await page.evaluate(() => document.getElementById("runnerCount").textContent);
  log("practice starts 1/15", t.trim() === "1 / 15", t);
  await page.click("[data-opt='2']");
  await sleep(200);
  const pExplain = await page.evaluate(() =>
    !document.getElementById("runnerExplain").classList.contains("hidden"));
  log("practice instant explanation", pExplain);
  await page.click("#runnerQuitBtn");
  await sleep(300);

  /* mini-mock: timer + no instant feedback + results */
  await page.click("#mockBtn");
  await sleep(300);
  await page.click("#miniMockBtn");
  await sleep(400);
  t = await page.evaluate(() => document.getElementById("runnerCount").textContent);
  log("mini-mock starts 1/20", t.trim() === "1 / 20", t);
  const timer = await page.evaluate(() => {
    const e = document.getElementById("runnerTimer");
    return { visible: !e.classList.contains("hidden"), text: e.textContent };
  });
  log("mini-mock timer running", timer.visible && /19:|20:/.test(timer.text), timer.text);
  await page.click("[data-opt='0']");
  await sleep(200);
  const noFeedback = await page.evaluate(() =>
    document.getElementById("runnerExplain").classList.contains("hidden"));
  log("mock gives NO instant feedback", noFeedback);
  for (let i = 0; i < 19; i++) {
    await page.click("#runnerNextBtn");
    await sleep(60);
    await page.click("[data-opt='0']");
    await sleep(60);
  }
  await page.click("#runnerFinishBtn");
  await sleep(500);
  t = await page.evaluate(() => document.getElementById("resultsScore").textContent);
  log("mini-mock projected score /100", /\/ 100/.test(t), t);
  const tables = await page.evaluate(() => document.getElementById("resultsTables").innerText);
  log("mock results show paper table + focus areas",
    /Scaled/.test(tables) && /Focus areas/.test(tables));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-mock-results.png") });

  /* shop: Telegram-only outside Telegram + leaderboard from mock API */
  await page.evaluate(() => document.querySelector("[data-home]").click());
  await sleep(300);
  await page.click("#menuBtn");
  await sleep(800);
  const shop = await page.evaluate(() => ({
    note: document.getElementById("shopStatusText").textContent,
    btn: document.getElementById("buyPassBtn").textContent,
    disabled: document.getElementById("buyPassBtn").disabled,
    board: document.getElementById("boardList").innerText
  }));
  log("shop Telegram-only state outside Telegram",
    shop.disabled && /Telegram/.test(shop.note), shop.btn);
  log("leaderboard loads from API", /Ada/.test(shop.board), shop.board.replace(/\n/g, " "));
  const ranks = await page.evaluate(() =>
    [...document.querySelectorAll("#boardList .rank")].map((r) => r.className + ":" + r.textContent));
  log("leaderboard rank badges (no medal emoji)",
    ranks.length === 2 && /r1:1/.test(ranks[0]) && /r2:2/.test(ranks[1]), ranks.join(" "));

  /* theme picker: 3 accents, applies + persists */
  await page.click('[data-theme-pick="royal"]');
  await sleep(250);
  const theme = await page.evaluate(() => ({
    attr: document.documentElement.getAttribute("data-theme"),
    saved: JSON.parse(localStorage.getItem("prepnaija-v1") || "{}").theme,
    sel: document.querySelector('[data-theme-pick="royal"]').classList.contains("sel")
  }));
  log("royal theme applies + persists",
    theme.attr === "royal" && theme.saved === "royal" && theme.sel, JSON.stringify(theme));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-panel-royal.png") });
  await page.click('[data-theme-pick="naija"]');
  await sleep(200);
  const backTheme = await page.evaluate(() =>
    document.documentElement.getAttribute("data-theme"));
  log("theme switches back to naija", backTheme === "naija", backTheme);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-shop.png") });

  log("zero console errors", errors.length === 0, errors.join(" | ").slice(0, 200));

  await browser.close();
  siteServer.close(); apiServer.close();
  const passed = results.filter((r) => r[1]).length;
  console.log("\n" + passed + "/" + results.length + " browser checks passed");
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
