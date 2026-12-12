# PrepNaija 🎓

JAMB practice Telegram Mini App + bot: a 10-question Daily Quiz (same set for
everyone each UTC day, with leaderboard), free subject practice with instant
explanations and weak-topic summaries, and timed mock exams with a projected
UTME score /400.

- **Site / Mini App:** https://iambangees.github.io/prepnaija/ (static, `site/`)
- **Bot Worker:** `bot/worker.js` on Cloudflare (`prepnaija-bot`), Git-connected
  deploys, KV binding `GAME_KV`
- **API relay:** `proxy/` on Vercel (`prepnaija-api`) — some mobile networks
  can't reach `*.workers.dev` from Telegram's WebView, so the app talks to
  the relay first and falls back to the Worker directly.
- Setup: see `BOT_SETUP.md`.

## Question bank
Original questions written in JAMB style across Use of English, Mathematics,
Biology and Government (`site/questions-*.js`), each with a topic tag and a
teaching explanation. **Not official JAMB past papers; PrepNaija is not
affiliated with JAMB.** The bank is validated by `test-unit.js` (counts,
unique options, answer distribution, no duplicates).

## Monetisation
Mock Pass — **50 ⭐ for 30 days** of unlimited Full Mocks (English 60q +
3 subjects × 40q, timed like UTME). Daily Quiz, subject practice and the
free mini-mock stay free. Stars buy the pass only; no prizes.
Earned Stars: 21-day hold per payment, withdraw from 1,000 ⭐ via Fragment
in TON at $0.013/Star.

## Honest limits
- Leaderboard is best-effort: scores are sanity-capped (0–10) and identity is
  verified Telegram initData, but a determined cheat could still fake a
  perfect daily score. It's a study motivator, not a prize board.
- Projected UTME score is an estimate from practice performance, not a
  guarantee of exam-day results.
- 4 subjects in v1 (English, Maths, Biology, Government). More subjects and
  a bigger bank are the obvious v2.
- KV list-based leaderboards are fine at this scale; revisit if thousands
  of daily players arrive.

## Tests
- `node test-unit.js` — bank validation, daily determinism, scoring maths
- `node bot/test-bot.js` — initData, scores, invoices, payment grant/dedupe
- `node test-browser.js` — headless end-to-end (mock API)
