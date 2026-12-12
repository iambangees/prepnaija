# PrepNaija bot Worker

Single-file Cloudflare Worker (`worker.js`), no dependencies. Git-connected
deploy via `wrangler.toml` at repo root — never hand-paste into the dashboard
editor. Secrets (`BOT_TOKEN`, `SETUP_KEY`, `WEBHOOK_SECRET`) live in
Cloudflare only. KV binding `GAME_KV` stores daily scores, bests, mock
projections, Mock Pass entitlements and payment dedupe keys.
Tests: `node bot/test-bot.js` (mocked Telegram + in-memory KV).
