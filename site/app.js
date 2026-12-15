/* PrepNaija — JAMB practice Mini App + plain-browser app.
   Daily quiz is UTC-seeded (helpers.js): identical 10 questions for
   everyone. Scores/entitlements go through the Worker API; identity is
   the signed Telegram initData, verified server-side. Outside Telegram
   practice, daily quiz and mini-mock work locally; leaderboard score
   submission and the Stars shop need Telegram, and the UI says so.
   Questions are original, written in JAMB style — not official past
   papers, no JAMB affiliation. */
(function () {
  "use strict";
  var H = window.PrepHelpers;
  var IC = window.PrepIcons;
  var icon = function (n, sz) { return IC.icon(n, sz || 20); };
  var BANK = window.PrepQuestions || {};
  var $ = function (id) { return document.getElementById(id); };
  var LETTERS = ["A", "B", "C", "D"];

  var params = new URLSearchParams(location.search);
  // Primary API route is the Vercel relay: some mobile networks fail to
  // reach *.workers.dev from Telegram's WebView. Direct Worker is fallback.
  var API_BASE = params.get("api") || "https://prepnaija-api.vercel.app";
  var API_FALLBACK = "https://prepnaija-bot.iambangees.workers.dev";
  var APP_URL = "https://iambangees.github.io/prepnaija/";

  /* ---------- family footer (hidden inside Telegram) ---------- */
  var familyHtml = '<a href="https://iambangees.github.io/bangees-hub/" style="color:#cfe0ff;text-decoration:none;font-weight:600;">More projects by Bangees ' + icon("arrowRight", 16) + '</a>';
  $("familyNav").innerHTML = familyHtml;
  $("familyNavPanel").innerHTML = familyHtml;

  /* ---------- Telegram layer ---------- */
  var wa = (window.Telegram && window.Telegram.WebApp) || null;
  var inTelegram = !!(wa && wa.initData);
  var initData = inTelegram ? wa.initData : "";
  var tgUser = inTelegram && wa.initDataUnsafe ? wa.initDataUnsafe.user : null;
  if (inTelegram) {
    document.body.classList.add("telegram");
    try { wa.ready(); } catch (e) {}
    try { wa.expand(); } catch (e) {}
  }

  /* ---------- local state ---------- */
  var LS_KEY = "prepnaija-v1";
  var state = { streak: null, bestDaily: null, bestMock: null, subjectBest: {} };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved && typeof saved === "object") state = Object.assign(state, saved);
  } catch (e) {}
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------- accent theme (3 choices, saved on device) ---------- */
  var THEMES = ["naija", "royal", "sunset"];
  function applyTheme(t) {
    if (THEMES.indexOf(t) < 0) t = "naija";
    document.documentElement.setAttribute("data-theme", t);
    state.theme = t;
    document.querySelectorAll("[data-theme-pick]").forEach(function (b) {
      b.classList.toggle("sel", b.getAttribute("data-theme-pick") === t);
      b.setAttribute("aria-pressed", b.getAttribute("data-theme-pick") === t ? "true" : "false");
    });
  }
  document.querySelectorAll("[data-theme-pick]").forEach(function (b) {
    b.onclick = function () { applyTheme(b.getAttribute("data-theme-pick")); saveState(); };
  });

  var ent = { mockPassUntil: 0, loaded: false };
  function passActive() { return ent.mockPassUntil > Date.now(); }

  /* ---------- API ---------- */
  function api(path, opts) {
    var attempt = function (base, n) {
      return fetch(base + path, opts).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          return { status: r.status, body: j };
        });
      }).catch(function (e) {
        if (n < 3) {
          return new Promise(function (res) { setTimeout(res, 700 * n); })
            .then(function () { return attempt(base, n + 1); });
        }
        if (base !== API_FALLBACK && !params.get("api")) return attempt(API_FALLBACK, 1);
        throw e;
      });
    };
    return attempt(API_BASE, 1);
  }
  function apiPost(path, payload) {
    return api(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  }
  function refreshEntitlements() {
    if (!inTelegram) { renderShop(); return Promise.resolve(ent); }
    return api("/api/entitlements?initData=" + encodeURIComponent(initData))
      .then(function (r) {
        if (r.status === 200 && r.body && r.body.ok) {
          ent.mockPassUntil = r.body.mockPassUntil || 0;
          ent.loaded = true;
        }
        renderShop(); renderHome();
        return ent;
      })
      .catch(function () { renderShop(); return ent; });
  }

  /* ---------- screens ---------- */
  var SCREENS = ["screenHome", "screenPracticeSetup", "screenMockSetup",
    "screenRunner", "screenResults"];
  function show(id) {
    SCREENS.forEach(function (s) { $(s).classList.toggle("hidden", s !== id); });
    window.scrollTo(0, 0);
    syncBack();
  }
  document.querySelectorAll("[data-home]").forEach(function (b) {
    b.onclick = function () { stopTimer(); show("screenHome"); renderHome(); };
  });

  function subjectName(key) {
    var s = H.SUBJECTS.filter(function (x) { return x.key === key; })[0];
    return s ? s.name : key;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- home ---------- */
  function renderHome() {
    var streak = H.streakAlive(state.streak, H.todayKey());
    $("streakText").textContent = streak > 0
      ? streak + "-day streak — keep it burning"
      : "Start your streak today";
    $("greetingText").textContent = tgUser && tgUser.first_name
      ? "Welcome, " + tgUser.first_name + ". Small daily practice beats one big cram."
      : "Small daily practice beats one big cram.";
    $("dailyBestText").textContent = state.bestDaily != null
      ? "Your best daily score: " + state.bestDaily + " / " + H.DAILY_COUNT
      : "";
    $("subjectGrid").innerHTML = H.SUBJECTS.map(function (s) {
      var n = (BANK[s.key] || []).length;
      var best = state.subjectBest[s.key];
      return '<button class="subjectCard" data-subject="' + s.key + '">' +
        '<div class="icon">' + icon(s.icon, 28) + '</div>' +
        '<div class="name">' + s.name + '</div>' +
        '<div class="meta">' + n + " questions" +
        (best ? " · best " + best.correct + "/" + best.total : "") +
        "</div></button>";
    }).join("");
    document.querySelectorAll("[data-subject]").forEach(function (b) {
      b.onclick = function () { openPracticeSetup(b.getAttribute("data-subject")); };
    });
    $("passStatusText").textContent = !inTelegram
      ? "Full Mock needs the Mock Pass (Telegram). The free mini-mock works right here."
      : passActive()
        ? "Mock Pass active until " + new Date(ent.mockPassUntil).toDateString() + "."
        : "Free mini-mock for everyone. Full Mock unlocks with the Mock Pass (50 Stars / 30 days).";
  }

  /* ---------- practice setup ---------- */
  var practiceSubject = "english", practiceTopic = "";
  function openPracticeSetup(key) {
    practiceSubject = key; practiceTopic = "";
    $("practiceTitle").textContent = subjectName(key) + " practice";
    var topics = [];
    (BANK[key] || []).forEach(function (q) {
      if (topics.indexOf(q.topic) < 0) topics.push(q.topic);
    });
    $("topicChips").innerHTML =
      '<button class="chip sel" data-topic="">Mixed (all topics)</button>' +
      topics.map(function (t) {
        return '<button class="chip" data-topic="' + esc(t) + '">' + esc(t) + "</button>";
      }).join("");
    document.querySelectorAll("#topicChips .chip").forEach(function (c) {
      c.onclick = function () {
        practiceTopic = c.getAttribute("data-topic");
        document.querySelectorAll("#topicChips .chip").forEach(function (x) {
          x.classList.toggle("sel", x === c);
        });
      };
    });
    show("screenPracticeSetup");
  }
  $("practiceStartBtn").onclick = function () {
    var pool = (BANK[practiceSubject] || []).filter(function (q) {
      return !practiceTopic || q.topic === practiceTopic;
    });
    var qs = H.selectQuestions(pool, Math.min(15, pool.length)).map(function (q) {
      return normalize(q, practiceSubject);
    });
    startRunner({ mode: "practice", title: subjectName(practiceSubject) + " practice",
      questions: qs, instant: true });
  };

  function normalize(q, subject) {
    return { subject: subject, topic: q.topic, q: q.q, passage: q.passage || "",
      options: q.options, answer: q.answer, why: q.why };
  }

  /* ---------- daily quiz ---------- */
  $("dailyBtn").onclick = function () {
    var day = H.todayKey();
    var qs = H.dailySelection(BANK, day).map(function (p) {
      return normalize(p.q, p.subject);
    });
    startRunner({ mode: "daily", title: "Daily Quiz — " + day,
      questions: qs, instant: true, day: day });
  };

  /* ---------- mock setup ---------- */
  var miniSubject = "english";
  var fullSubjects = [];
  $("mockBtn").onclick = function () {
    $("mockPassNote").textContent = !inTelegram
      ? "You're outside Telegram: the free mini-mock works here. Full Mock + Mock Pass need Telegram."
      : passActive()
        ? "Mock Pass active until " + new Date(ent.mockPassUntil).toDateString() + " — full mocks unlocked."
        : "Full Mock needs the Mock Pass (50 Stars for 30 days, in the menu shop).";
    $("miniMockChips").innerHTML = H.SUBJECTS.map(function (s) {
      return '<button class="chip' + (s.key === miniSubject ? " sel" : "") +
        '" data-mini="' + s.key + '">' + s.name + "</button>";
    }).join("");
    document.querySelectorAll("[data-mini]").forEach(function (c) {
      c.onclick = function () {
        miniSubject = c.getAttribute("data-mini");
        document.querySelectorAll("[data-mini]").forEach(function (x) {
          x.classList.toggle("sel", x === c);
        });
      };
    });
    var others = H.SUBJECTS.filter(function (s) { return s.key !== "english"; });
    if (!fullSubjects.length) fullSubjects = others.map(function (s) { return s.key; });
    $("fullMockChips").innerHTML = others.map(function (s) {
      return '<button class="chip' + (fullSubjects.indexOf(s.key) >= 0 ? " sel" : "") +
        '" data-full="' + s.key + '">' + s.name + "</button>";
    }).join("");
    document.querySelectorAll("[data-full]").forEach(function (c) {
      c.onclick = function () {
        var k = c.getAttribute("data-full");
        var i = fullSubjects.indexOf(k);
        if (i >= 0) fullSubjects.splice(i, 1); else fullSubjects.push(k);
        c.classList.toggle("sel");
      };
    });
    show("screenMockSetup");
  };
  function mockQuestions(papers) {
    var qs = [];
    papers.forEach(function (p) {
      var pool = BANK[p.subject] || [];
      H.selectQuestions(pool, Math.min(p.count, pool.length)).forEach(function (q) {
        qs.push(normalize(q, p.subject));
      });
    });
    return qs;
  }
  $("miniMockBtn").onclick = function () {
    var papers = [{ subject: miniSubject, count: 20 }];
    startRunner({ mode: "mock", title: "Mini-mock — " + subjectName(miniSubject),
      questions: mockQuestions(papers), instant: false,
      seconds: 20 * 60, papers: papers, full: false });
  };
  $("fullMockBtn").onclick = function () {
    if (fullSubjects.length !== 3) {
      alert("Pick exactly 3 subjects to go with Use of English.");
      return;
    }
    if (!passActive()) {
      openPanel();
      return;
    }
    var papers = [{ subject: "english", count: 60 }].concat(
      fullSubjects.map(function (k) { return { subject: k, count: 40 }; }));
    startRunner({ mode: "mock", title: "Full Mock Exam",
      questions: mockQuestions(papers), instant: false,
      seconds: 180 * 60, papers: papers, full: true });
  };

  /* ---------- runner ---------- */
  var run = null, timerId = null;
  function startRunner(cfg) {
    run = Object.assign({}, cfg, {
      idx: 0, answers: cfg.questions.map(function () { return -1; }),
      locked: cfg.questions.map(function () { return false; }),
      secondsLeft: cfg.seconds || 0
    });
    show("screenRunner");
    renderQuestion();
    stopTimer();
    if (cfg.seconds) {
      $("runnerTimer").classList.remove("hidden");
      tickTimer();
      timerId = setInterval(function () {
        run.secondsLeft--;
        tickTimer();
        if (run.secondsLeft <= 0) { stopTimer(); finishRun(true); }
      }, 1000);
    } else {
      $("runnerTimer").classList.add("hidden");
    }
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function tickTimer() {
    var el = $("runnerTimer");
    el.innerHTML = icon("timer", 18) + H.formatClock(run.secondsLeft);
    el.classList.toggle("low", run.secondsLeft <= 60);
  }
  function renderQuestion() {
    var q = run.questions[run.idx];
    $("runnerTitle").textContent = run.title;
    $("runnerCount").textContent = (run.idx + 1) + " / " + run.questions.length;
    $("runnerProgress").style.width =
      Math.round(((run.idx + 1) / run.questions.length) * 100) + "%";
    $("runnerTopic").textContent = subjectName(q.subject) + " · " + q.topic;
    var p = $("runnerPassage");
    if (q.passage) { p.textContent = q.passage; p.classList.remove("hidden"); }
    else p.classList.add("hidden");
    $("runnerQuestion").textContent = q.q;
    var locked = run.locked[run.idx];
    $("runnerOptions").innerHTML = q.options.map(function (opt, i) {
      var cls = "opt";
      if (locked && run.instant) {
        if (i === q.answer) cls += " right";
        else if (i === run.answers[run.idx]) cls += " wrong";
      } else if (run.answers[run.idx] === i) cls += " sel";
      var mark = "";
      if (locked && run.instant && i === q.answer) mark = '<span class="mark">' + icon("checkCircle", 22) + "</span>";
      else if (locked && run.instant && i === run.answers[run.idx]) mark = '<span class="mark">' + icon("xCircle", 22) + "</span>";
      return '<button class="' + cls + '" data-opt="' + i + '"' +
        (locked && run.instant ? " disabled" : "") + '><span class="letter">' +
        LETTERS[i] + ".</span>" + esc(opt) + mark + "</button>";
    }).join("");
    document.querySelectorAll("[data-opt]").forEach(function (b) {
      b.onclick = function () { answerCurrent(parseInt(b.getAttribute("data-opt"), 10)); };
    });
    var ex = $("runnerExplain");
    if (locked && run.instant) {
      var right = run.answers[run.idx] === q.answer;
      ex.className = "explain " + (right ? "good" : "bad");
      ex.innerHTML = icon(right ? "checkCircle" : "xCircle", 20) + "<strong>" +
        (right ? "Correct!" : "Not quite — answer is " + LETTERS[q.answer] + ".") +
        "</strong> " + esc(q.why);
    } else {
      ex.className = "explain hidden"; ex.innerHTML = "";
    }
    var last = run.idx === run.questions.length - 1;
    $("runnerPrevBtn").classList.toggle("hidden", run.instant || run.idx === 0);
    $("runnerNextBtn").classList.toggle("hidden", last);
    $("runnerNextBtn").disabled = run.instant && !locked;
    $("runnerNextBtn").innerHTML = "Next" + icon("arrowRight", 18);
    $("runnerFinishBtn").classList.toggle("hidden", !last);
    $("runnerFinishBtn").disabled = run.instant && !locked;
    $("runnerFinishBtn").textContent = run.mode === "mock" ? "Submit mock" : "See results";
  }
  function answerCurrent(i) {
    if (run.locked[run.idx] && run.instant) return;
    run.answers[run.idx] = i;
    if (run.instant) run.locked[run.idx] = true;
    renderQuestion();
  }
  $("runnerPrevBtn").onclick = function () {
    if (run.idx > 0) { run.idx--; renderQuestion(); }
  };
  $("runnerNextBtn").onclick = function () {
    if (run.idx < run.questions.length - 1) { run.idx++; renderQuestion(); }
  };
  $("runnerFinishBtn").onclick = function () { finishRun(false); };
  $("runnerQuitBtn").onclick = function () {
    if (confirm("Quit this session? Your answers so far will be lost.")) {
      stopTimer(); run = null; show("screenHome"); renderHome();
    }
  };

  /* ---------- results ---------- */
  function weakTable(results) {
    var weak = H.weakTopics(results).slice(0, 6);
    if (!weak.length) return "";
    return "<h3>" + icon("target", 19) + "Focus areas (weakest first)</h3><table>" +
      weak.map(function (t) {
        return "<tr><td>" + esc(t.topic) + '</td><td class="num">' + t.correct + "/" +
          t.total + '</td><td><div class="weakBar"><div style="width:' + t.pct +
          '%"></div></div></td><td class="num">' + t.pct + "%</td></tr>";
      }).join("") + "</table>";
  }
  function reviewHtml() {
    return run.questions.map(function (q, i) {
      var mine = run.answers[i];
      var ok = mine === q.answer;
      return '<div class="reviewQ"><div class="muted">' + subjectName(q.subject) +
        " · " + esc(q.topic) + '</div><div style="font-weight:650;">' +
        (i + 1) + ". " + esc(q.q) + '</div>' +
        '<div class="verdict ' + (ok ? "ok" : "no") + '">' +
        (ok ? icon("checkCircle", 18) + " You got it" : icon("xCircle", 18) + " " + (mine >= 0
          ? "You chose " + LETTERS[mine] + " (" + esc(q.options[mine]) + ")"
          : "No answer")) + "</div>" +
        "<div>Correct: <strong>" + LETTERS[q.answer] + ". " + esc(q.options[q.answer]) +
        "</strong></div><div class=\"muted\">" + esc(q.why) + "</div></div>";
    }).join("");
  }
  function finishRun(timedOut) {
    stopTimer();
    var qs = run.questions;
    var correct = H.scoreAnswers(qs, run.answers);
    var results = qs.map(function (q, i) {
      return { topic: q.topic, correct: run.answers[i] === q.answer };
    });
    state.streak = H.streakUpdate(state.streak, H.todayKey());
    var title = "", score = "", sub = "", note = "", tables = "", actions = "";

    if (run.mode === "daily") {
      title = "Daily Quiz results";
      score = correct + " / " + qs.length;
      sub = "today's set · " + run.day;
      if (state.bestDaily == null || correct > state.bestDaily) state.bestDaily = correct;
      note = correct >= 8 ? "Sharp work — top of the class today." : correct >= 5
        ? "Good effort — read the explanations and tomorrow is yours."
        : "Every master was once a beginner. The explanations below are the real prize.";
      tables = weakTable(results);
      actions = '<button class="btn gold" id="shareDailyBtn">' + icon("share", 19) + 'Share my score</button>' +
        '<p class="muted" id="dailySubmitNote" style="text-align:center;">' +
        (inTelegram ? "Submitting to the leaderboard…"
          : "Open PrepNaija in Telegram to put this score on the leaderboard.") + "</p>";
    } else if (run.mode === "practice") {
      var subj = qs[0] ? qs[0].subject : practiceSubject;
      title = subjectName(subj) + " practice";
      score = correct + " / " + qs.length;
      sub = Math.round((correct / qs.length) * 100) + "% correct";
      var prev = state.subjectBest[subj];
      if (!prev || correct / qs.length > prev.correct / prev.total) {
        state.subjectBest[subj] = { correct: correct, total: qs.length };
      }
      note = "Check your focus areas, then run it again — repetition is how it sticks.";
      tables = weakTable(results);
    } else { /* mock */
      var papers = run.papers.map(function (p) {
        var idxs = qs.map(function (q, i) { return q.subject === p.subject ? i : -1; })
          .filter(function (i) { return i >= 0; });
        return { subject: p.subject,
          correct: idxs.filter(function (i) { return run.answers[i] === qs[i].answer; }).length,
          total: idxs.length };
      });
      var proj = H.projectUTME(papers);
      title = run.full ? "Full Mock results" : "Mini-mock results";
      score = proj.total + " / " + proj.max;
      sub = run.full ? "projected UTME score" : "projected paper score (scaled /100)";
      note = (timedOut ? "Time up! " : "") + (run.full
        ? H.projectionBand(proj.total)
        : "That's one paper. A Full Mock projects your whole UTME /400.");
      tables = "<table><tr><th>Paper</th><th class=\"num\">Score</th><th class=\"num\">Scaled</th></tr>" +
        proj.perPaper.map(function (p) {
          return "<tr><td>" + subjectName(p.subject) + '</td><td class="num">' +
            p.correct + "/" + p.total + '</td><td class="num">' + p.scaled + " / 100</td></tr>";
        }).join("") + "</table>" + weakTable(results);
      if (run.full) {
        if (state.bestMock == null || proj.total > state.bestMock) state.bestMock = proj.total;
        if (inTelegram) {
          apiPost("/api/mock-result", { initData: initData, projection: proj.total })
            .catch(function () {});
        }
      }
    }
    saveState();
    $("resultsTitle").textContent = title;
    $("resultsScore").textContent = score;
    $("resultsSub").textContent = sub;
    $("resultsNote").textContent = note;
    $("resultsTables").innerHTML = tables;
    $("resultsActions").innerHTML = actions;
    $("reviewList").innerHTML = reviewHtml();
    $("reviewCard").classList.remove("hidden");
    show("screenResults");

    if (run.mode === "daily") {
      var shareText = "PrepNaija Daily Quiz: I scored " + correct + "/" + qs.length +
        " today. Same questions for everyone — beat me: " + APP_URL;
      var sb = $("shareDailyBtn");
      if (sb) sb.onclick = function () {
        if (wa && wa.openTelegramLink) {
          wa.openTelegramLink("https://t.me/share/url?url=" +
            encodeURIComponent(APP_URL) + "&text=" + encodeURIComponent(shareText));
        } else if (navigator.share) {
          navigator.share({ text: shareText }).catch(function () {});
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(shareText);
          sb.textContent = "Copied — paste it anywhere";
        }
      };
      if (inTelegram) {
        apiPost("/api/score", { initData: initData, score: correct, day: run.day })
          .then(function (r) {
            var el = $("dailySubmitNote");
            if (!el) return;
            el.textContent = r.status === 200 && r.body && r.body.ok
              ? "You're #" + r.body.rank + " on today's board (best " + r.body.bestToday + ")."
              : "Score couldn't be submitted right now — it still counts here.";
          })
          .catch(function () {
            var el = $("dailySubmitNote");
            if (el) el.textContent = "Score couldn't be submitted (offline) — it still counts here.";
          });
      }
    }
    run = null;
  }

  /* ---------- panel / profile / leaderboard / shop ---------- */
  var panelOpen = false;
  function openPanel() {
    panelOpen = true;
    $("panel").classList.add("open");
    $("panelBackdrop").classList.add("open");
    renderProfile();
    loadBoard();
    refreshEntitlements().then(renderProfile);
    syncBack();
  }
  function closePanel() {
    panelOpen = false;
    $("panel").classList.remove("open");
    $("panelBackdrop").classList.remove("open");
    syncBack();
  }
  $("menuBtn").onclick = openPanel;
  $("panelClose").onclick = closePanel;
  $("panelBackdrop").onclick = closePanel;
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closePanel();
  });
  function syncBack() {
    if (!inTelegram || !wa.BackButton) return;
    if (panelOpen) wa.BackButton.show(); else wa.BackButton.hide();
  }
  if (inTelegram && wa.BackButton) wa.BackButton.onClick(closePanel);

  function renderProfile() {
    var name = tgUser
      ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ") || tgUser.username || "Student"
      : "Guest student";
    var avatar = tgUser && tgUser.photo_url
      ? '<img src="' + esc(tgUser.photo_url) + '" alt="">'
      : '<div class="avatarFallback">' + esc(name.charAt(0).toUpperCase()) + "</div>";
    $("profileRow").innerHTML = avatar + "<div><strong>" + esc(name) + "</strong>" +
      '<div class="muted">' + (inTelegram ? "Telegram student" : "Outside Telegram — scores stay on this device") +
      "</div></div>";
    var streak = H.streakAlive(state.streak, H.todayKey());
    var stats = [
      [streak + icon("flame", 20), "Day streak"],
      [state.bestDaily != null ? state.bestDaily + "/" + H.DAILY_COUNT : "—", "Best daily"],
      [state.bestMock != null ? state.bestMock + "/400" : "—", "Best mock projection"],
      [passActive() ? "Active" + icon("starFill", 19).replace('class="ic"', 'class="ic starIc"') : "Free", "Mock Pass"]
    ];
    $("profileStats").innerHTML = stats.map(function (s) {
      return '<div class="stat"><div class="v">' + s[0] + '</div><div class="k">' + s[1] + "</div></div>";
    }).join("");
  }

  var boardMode = "today";
  $("boardTodayTab").onclick = function () { boardMode = "today"; loadBoard(); };
  $("boardAllTab").onclick = function () { boardMode = "all"; loadBoard(); };
  function loadBoard() {
    $("boardTodayTab").classList.toggle("sel", boardMode === "today");
    $("boardAllTab").classList.toggle("sel", boardMode === "all");
    $("boardList").innerHTML = '<p class="muted">Loading…</p>';
    var path = boardMode === "all"
      ? "/api/leaderboard?all=1"
      : "/api/leaderboard?day=" + H.todayKey();
    api(path).then(function (r) {
      if (r.status !== 200 || !r.body || !r.body.ok) throw new Error("bad");
      var rows = r.body.rows || [];
      if (!rows.length) {
        $("boardList").innerHTML = '<p class="muted">' +
          (boardMode === "today"
            ? "No scores yet today. Play the Daily Quiz and be first."
            : "No scores yet. The board is waiting.") + "</p>";
        return;
      }
      $("boardList").innerHTML = rows.map(function (row, i) {
        var medal = '<span class="rank' + (i < 3 ? " r" + (i + 1) : "") + '">' + (i + 1) + "</span>";
        return '<div class="boardRow"><span>' + medal + esc(row.name) +
          "</span><strong>" + row.score + " / " + H.DAILY_COUNT + "</strong></div>";
      }).join("");
    }).catch(function () {
      $("boardList").innerHTML =
        '<p class="muted">Leaderboard unavailable right now — practice still works, try again later.</p>';
    });
  }

  function renderShop() {
    var btn = $("buyPassBtn"), note = $("shopStatusText");
    if (!inTelegram) {
      note.textContent = "Open PrepNaija inside Telegram to buy with Stars.";
      btn.disabled = true;
      btn.textContent = "Mock Pass — Telegram only";
      return;
    }
    if (passActive()) {
      note.textContent = "Active until " + new Date(ent.mockPassUntil).toDateString() +
        ". Buying again extends it by 30 days.";
      btn.disabled = false;
      btn.innerHTML = icon("starFill", 19) + "Extend Mock Pass — 50 Stars";
    } else {
      note.textContent = ent.loaded ? "" : "Checking your pass status…";
      btn.disabled = false;
      btn.innerHTML = icon("starFill", 19) + "Buy Mock Pass — 50 Stars";
    }
  }
  function buyPass() {
    if (!inTelegram) return;
    var btn = $("buyPassBtn");
    btn.disabled = true;
    apiPost("/api/invoice", { initData: initData, item: "mockpass" })
      .then(function (r) {
        if (r.status !== 200 || !r.body || !r.body.link) {
          throw new Error((r.body && r.body.error) || "invoice failed");
        }
        return new Promise(function (resolve) {
          wa.openInvoice(r.body.link, function (status) {
            if (status !== "paid") { resolve(false); return; }
            var tries = 0;
            (function poll() {
              refreshEntitlements().then(function () {
                if (passActive() || ++tries >= 10) { resolve(passActive()); return; }
                setTimeout(poll, 1200);
              });
            })();
          });
        });
      })
      .then(function (ok) {
        renderShop(); renderHome();
        if (ok && wa.showAlert) {
          wa.showAlert("Mock Pass active! Full mocks unlocked for 30 days. Go set one up.");
        }
      })
      .catch(function (e) {
        var msg = "Couldn't open the Stars payment: " + ((e && e.message) || e) +
          ". Screenshot this and send it to Abubakar.";
        if (wa && wa.showAlert) wa.showAlert(msg); else alert(msg);
        renderShop();
      });
  }
  $("buyPassBtn").onclick = buyPass;

  /* ---------- boot ---------- */
  IC.hydrate(document);
  applyTheme(state.theme || "naija");
  renderHome();
  renderShop();
  if (inTelegram) refreshEntitlements();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
