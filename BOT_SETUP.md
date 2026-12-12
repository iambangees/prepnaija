# PrepNaija — setup steps (Abubakar)

Everything is built and tested locally. These are the exact steps to take it
live, in order. Same proven pattern as Orange Hunt — do not hand-paste
Worker code into the Cloudflare editor (it drifts); Git-connected deploys only.

## 1. Create the GitHub repo
- New public repo named **`prepnaija`** (no README), then tell Muse "Done" —
  Muse pushes `main` + `gh-pages` and verifies
  https://iambangees.github.io/prepnaija/ is live.

## 2. Create the bot in BotFather
- @BotFather → `/newbot`
- Name: **PrepNaija 🎓**
- Username: try **@PrepNaijaBot** first; if taken, **@PrepNaijaJambBot**.
- Keep the token to yourself — never paste it in chat. It goes only into
  Cloudflare's secret box (step 5).
- `/setdescription`: `JAMB practice that actually teaches — daily quiz, subject practice with explanations, timed mocks with projected UTME score. Original JAMB-style questions.`
- `/setabouttext`: `PrepNaija 🎓 Daily quiz, free practice, timed mocks. Mock Pass 50 Stars / 30 days.`
- `/setuserpic`: use `site/icon-512.png` from the repo.

## 3. Create the KV namespace
- Cloudflare dashboard → Workers & Pages → KV → Create namespace:
  **`prepnaija-game`**
- Copy its ID and give it to Muse (the ID is not secret) — Muse puts it in
  `wrangler.toml` (replacing `REPLACE_WITH_KV_ID`) and pushes.

## 4. Git-connect the Worker
- Cloudflare → Workers & Pages → Create → Import a repository →
  `iambangees/prepnaija` (add only this repo to the Cloudflare GitHub app if
  asked; GitHub may email a sudo code).
- Worker name: **prepnaija-bot**
- **Production branch: `main`** (Cloudflare may default to `gh-pages` — fix it!)
- Root directory: `/` · Build command: (none) · Deploy command: `npx wrangler deploy`

## 5. Set the three secrets (you, in Cloudflare)
Worker → Settings → Variables and Secrets → add as **Secret**:
- `BOT_TOKEN` — from BotFather (only you handle this)
- `SETUP_KEY` — Muse generates one for you
- `WEBHOOK_SECRET` — Muse generates one for you

## 6. Run setup
Open in a browser (Muse gives you the exact URL):
`https://prepnaija-bot.iambangees.workers.dev/setup?key=<SETUP_KEY>`
Expect: webhook ok, commands ok, KV bound yes. (If Telegram says "Failed to
resolve host" for the fresh workers.dev subdomain, wait ~15 minutes and
retry unchanged.)

## 7. Create the Vercel relay
- Vercel → Add New Project → import `iambangees/prepnaija` **main branch**
- Project name: **prepnaija-api** · Root Directory: **proxy** · Framework: Other
- Deploy. Verify `https://prepnaija-api.vercel.app/api/leaderboard?day=<today>`
  returns JSON. (Relay exists because some mobile networks can't reach
  workers.dev from Telegram's WebView — the Orange Hunt lesson.)

## 8. Register the Mini App + menu button in BotFather
- `/mybots` → your bot → Bot Settings → Menu Button → Configure
- URL: `https://iambangees.github.io/prepnaija/`
- Label: `🎓 Study`
- Optional `/newapp`: title PrepNaija, short name `prepnaija`, same URL,
  photo `site/banner.png` cropped to 1280×720.

## 9. Test on your phone
1. Send the bot `/start` → tap **🎓 Open PrepNaija**
2. Play the Daily Quiz → score lands on the leaderboard (☰ menu)
3. Free mini-mock → results + review show
4. Tap Full Mock → shop opens → Mock Pass sheet shows "Confirm and Pay 50 Stars"
   (only complete the purchase if you want to spend the Stars)
