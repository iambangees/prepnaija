/* PrepNaija — unit tests: question bank validation + helpers maths.
   Run: node test-unit.js */
const H = require("./site/helpers.js");
const BANK = {
  english: require("./site/questions-english.js"),
  maths: require("./site/questions-maths.js"),
  biology: require("./site/questions-biology.js"),
  government: require("./site/questions-government.js")
};
const MIN = { english: 120, maths: 100, biology: 100, government: 100 };

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) pass++;
  else { fail++; console.log("FAIL: " + name + (extra ? " :: " + extra : "")); }
}

/* ---- question bank validation ---- */
for (const key of Object.keys(BANK)) {
  const qs = BANK[key];
  ok(key + " count >= " + MIN[key], qs.length >= MIN[key], "got " + qs.length);
  const seen = new Set();
  let bad = 0;
  const dist = [0, 0, 0, 0];
  for (const q of qs) {
    if (!q.topic || !q.q || !q.why) bad++;
    if (!Array.isArray(q.options) || q.options.length !== 4) bad++;
    else if (new Set(q.options.map(String)).size !== 4) bad++;
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) bad++;
    else dist[q.answer]++;
    if (seen.has(q.q)) bad++;
    seen.add(q.q);
  }
  ok(key + " all questions well-formed (topic/q/why, 4 unique options, valid answer, no dup q)",
    bad === 0, bad + " bad");
  ok(key + " answer distribution roughly even",
    Math.max(...dist) - Math.min(...dist) <= Math.ceil(qs.length / 5),
    dist.join("/"));
  const topics = new Set(qs.map((q) => q.topic));
  ok(key + " topic coverage >= 6", topics.size >= 6, [...topics].join(", "));
  console.log("  " + key + ": " + qs.length + " questions, " + topics.size +
    " topics, answers " + dist.join("/"));
}
const total = Object.values(BANK).reduce((s, a) => s + a.length, 0);
ok("bank total >= 420", total >= 420, "got " + total);

/* ---- daily selection determinism ---- */
const d1 = H.dailySelection(BANK, "2026-12-12");
const d1b = H.dailySelection(BANK, "2026-12-12");
const d2 = H.dailySelection(BANK, "2026-12-13");
ok("daily has 10 questions", d1.length === 10);
ok("same day = same 10 (order too)",
  JSON.stringify(d1.map((p) => p.subject + p.index)) ===
  JSON.stringify(d1b.map((p) => p.subject + p.index)));
ok("different day differs",
  JSON.stringify(d1.map((p) => p.subject + p.index)) !==
  JSON.stringify(d2.map((p) => p.subject + p.index)));
const mix = {};
d1.forEach((p) => { mix[p.subject] = (mix[p.subject] || 0) + 1; });
ok("daily mixes all 4 subjects", Object.keys(mix).length === 4, JSON.stringify(mix));
ok("daily has no repeats",
  new Set(d1.map((p) => p.subject + p.index)).size === 10);

/* ---- scoring / projection ---- */
ok("scoreAnswers counts correct",
  H.scoreAnswers([{ answer: 1 }, { answer: 0 }, { answer: 3 }], [1, 2, -1]) === 1);
const proj = H.projectUTME([
  { subject: "english", correct: 45, total: 60 },
  { subject: "maths", correct: 30, total: 40 },
  { subject: "biology", correct: 20, total: 40 },
  { subject: "government", correct: 40, total: 40 }
]);
ok("projection scales papers /100", proj.perPaper.map((p) => p.scaled).join() === "75,75,50,100");
ok("projection total /400", proj.total === 300 && proj.max === 400);
ok("projection band at 300", /Excellent/.test(H.projectionBand(300)));
ok("projection band low", /Early days/.test(H.projectionBand(120)));

/* ---- weak topics ---- */
const weak = H.weakTopics([
  { topic: "Algebra", correct: true }, { topic: "Algebra", correct: false },
  { topic: "Geometry", correct: false }, { topic: "Geometry", correct: false },
  { topic: "Trig", correct: true }
]);
ok("weak topics weakest first", weak[0].topic === "Geometry" && weak[0].pct === 0);
ok("weak topics pct maths", weak.find((t) => t.topic === "Algebra").pct === 50);

/* ---- streak ---- */
let s = H.streakUpdate(null, "2026-12-10");
ok("streak starts at 1", s.streak === 1);
s = H.streakUpdate(s, "2026-12-10");
ok("same day keeps streak", s.streak === 1);
s = H.streakUpdate(s, "2026-12-11");
ok("next day increments", s.streak === 2);
s = H.streakUpdate(s, "2026-12-14");
ok("gap resets streak", s.streak === 1);
ok("streakAlive yesterday", H.streakAlive({ lastDay: "2026-12-11", streak: 5 }, "2026-12-12") === 5);
ok("streakAlive stale", H.streakAlive({ lastDay: "2026-12-09", streak: 5 }, "2026-12-12") === 0);

/* ---- misc ---- */
ok("formatClock", H.formatClock(65) === "1:05" && H.formatClock(3600) === "60:00");
ok("SHOP mockpass 50 stars", H.SHOP.mockpass.stars === 50);
ok("seeded shuffle deterministic",
  JSON.stringify(H.shuffled([1, 2, 3, 4, 5], H.mulberry32(7))) ===
  JSON.stringify(H.shuffled([1, 2, 3, 4, 5], H.mulberry32(7))));

console.log("\n" + pass + "/" + (pass + fail) + " unit checks passed");
process.exit(fail ? 1 : 0);
