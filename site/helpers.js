/* PrepNaija helpers — pure logic, shared by the app and Node tests (UMD).
   Daily quiz is UTC-seeded: identical 10 questions for everyone each day. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.PrepHelpers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SUBJECTS = [
    { key: "english", name: "Use of English", icon: "book" },
    { key: "maths", name: "Mathematics", icon: "sigma" },
    { key: "biology", name: "Biology", icon: "dna" },
    { key: "government", name: "Government", icon: "landmark" }
  ];

  /* Stars shop — keep in sync with bot/worker.js SHOP (tests assert it). */
  var SHOP = {
    mockpass: { item: "mockpass", title: "Mock Pass (30 days)", stars: 50,
      description: "Unlimited full timed mock exams with projected UTME score and weak-topic report for 30 days." }
  };
  var DAILY_COUNT = 10;
  var MOCK_PASS_DAYS = 30;

  function todayKey(now) {
    return new Date(now == null ? Date.now() : now).toISOString().slice(0, 10);
  }
  function seedFromString(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, rng) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  /* Daily quiz: 10 questions, mixed subjects (3/3/2/2, rotating which
     subjects get 3 by day), seeded by UTC date — same for everyone. */
  function dailySelection(bank, dayKey) {
    var rng = mulberry32(seedFromString("prepnaija-daily-" + dayKey));
    var keys = SUBJECTS.map(function (s) { return s.key; })
      .filter(function (k) { return bank[k] && bank[k].length; });
    var counts = {};
    var base = Math.floor(DAILY_COUNT / keys.length);
    var extra = DAILY_COUNT - base * keys.length;
    var rot = seedFromString(dayKey) % keys.length;
    keys.forEach(function (k, i) {
      counts[k] = base + (((i - rot + keys.length) % keys.length) < extra ? 1 : 0);
    });
    var picked = [];
    keys.forEach(function (k) {
      var pool = shuffled(bank[k].map(function (q, idx) {
        return { subject: k, index: idx, q: q };
      }), rng);
      picked = picked.concat(pool.slice(0, Math.min(counts[k], pool.length)));
    });
    return shuffled(picked, rng).slice(0, DAILY_COUNT);
  }

  /* Practice/mock selection: seeded or random shuffle of one subject,
     optionally filtered to a topic. */
  function selectQuestions(list, count, rng) {
    return shuffled(list, rng || Math.random).slice(0, count);
  }

  function scoreAnswers(questions, answers) {
    var correct = 0;
    questions.forEach(function (q, i) {
      if (answers[i] === q.answer) correct++;
    });
    return correct;
  }

  /* Projected UTME score /400: each paper scaled to /100. */
  function projectUTME(papers) {
    var perPaper = papers.map(function (p) {
      var scaled = p.total > 0 ? Math.round((p.correct / p.total) * 100) : 0;
      return { subject: p.subject, correct: p.correct, total: p.total, scaled: scaled };
    });
    var total = perPaper.reduce(function (s, p) { return s + p.scaled; }, 0);
    return { perPaper: perPaper, total: total, max: perPaper.length * 100 };
  }
  function projectionBand(total) {
    if (total >= 300) return "Excellent — competitive-course territory. Keep polishing.";
    if (total >= 250) return "Strong. Most courses are within reach at this level.";
    if (total >= 200) return "Solid base. Push your weakest paper up and 250 is close.";
    if (total >= 160) return "Getting there. Focus practice on your weakest topics below.";
    return "Early days — daily practice moves this fast. Start with your weakest topics.";
  }

  /* results: [{topic, correct:boolean}] → weakest first. */
  function weakTopics(results) {
    var by = {};
    results.forEach(function (r) {
      if (!by[r.topic]) by[r.topic] = { topic: r.topic, correct: 0, total: 0 };
      by[r.topic].total++;
      if (r.correct) by[r.topic].correct++;
    });
    return Object.keys(by).map(function (k) {
      var t = by[k];
      t.pct = t.total ? Math.round((t.correct / t.total) * 100) : 0;
      return t;
    }).sort(function (a, b) { return a.pct - b.pct || b.total - a.total; });
  }

  /* Streak: prev {lastDay, streak}; returns new state for dayKey. */
  function streakUpdate(prev, dayKey) {
    if (!prev || !prev.lastDay) return { lastDay: dayKey, streak: 1 };
    if (prev.lastDay === dayKey) return { lastDay: dayKey, streak: prev.streak || 1 };
    var prevMs = Date.parse(prev.lastDay + "T00:00:00Z");
    var dayMs = Date.parse(dayKey + "T00:00:00Z");
    if (dayMs - prevMs === 86400000) return { lastDay: dayKey, streak: (prev.streak || 0) + 1 };
    return { lastDay: dayKey, streak: 1 };
  }
  function streakAlive(prev, dayKey) {
    if (!prev || !prev.lastDay) return 0;
    var diff = Date.parse(dayKey + "T00:00:00Z") - Date.parse(prev.lastDay + "T00:00:00Z");
    return (diff === 0 || diff === 86400000) ? (prev.streak || 0) : 0;
  }

  function formatClock(seconds) {
    seconds = Math.max(0, Math.floor(seconds));
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  return {
    SUBJECTS: SUBJECTS, SHOP: SHOP, DAILY_COUNT: DAILY_COUNT,
    MOCK_PASS_DAYS: MOCK_PASS_DAYS, todayKey: todayKey,
    seedFromString: seedFromString, mulberry32: mulberry32,
    shuffled: shuffled, dailySelection: dailySelection,
    selectQuestions: selectQuestions, scoreAnswers: scoreAnswers,
    projectUTME: projectUTME, projectionBand: projectionBand,
    weakTopics: weakTopics, streakUpdate: streakUpdate,
    streakAlive: streakAlive, formatClock: formatClock
  };
});
