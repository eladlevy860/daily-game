# 🎲 Daily Game Hub

A private browser game hub for a small friend group (up to 6 players + 1 guest). You can play daily
puzzles solo, race each other on the same daily puzzle (no spoilers until you finish), or play together
live in rooms. There is one shared scoreboard with streaks and a champion of the week.

**Costs $0 forever.** It runs entirely on the Cloudflare Workers **Free** plan: static assets, a Worker,
and SQLite-backed Durable Objects. It needs no credit card, no paid APIs and no paid domain. You get a
free `https://daily-game.<your-subdomain>.workers.dev` URL.

| Game | Modes | Status |
|---|---|---|
| 🟩 Wordle | solo, daily | ✅ Phase 1 |
| 💎 Rare Answers | daily, solo, live (2–6) | ✅ Phase 3 |
| 🏆 Champion-dle | solo, daily | ✅ Phase 3 |
| 🐡 Pass the Puffer | live (2–6) | ✅ Phase 2, rebuilt in Phase 3 |
| 🧠 Mind Meld | daily, live (2–6) | ✅ Phase 4 |
| 📏 Guesstimate | daily, solo, live (1–6) | ✅ Phase 4 |
| 🕵️ Odd One Out | live (3–6) | ✅ Phase 4 |
| 📻 Dial In | live (2–6) | ✅ Phase 4 |

---

## Live site

**https://daily-game.elad860.workers.dev**: deployed on the free Workers plan, passcode and daily
secret already set as Worker secrets. To redeploy after changes: `npm run deploy` (needs
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment, or `npx wrangler login`).

## Deploy (one-time setup, all free, ~10 minutes)

Deploys happen automatically from GitHub Actions whenever `main` changes.

### 1. Create a free Cloudflare account
1. Go to <https://dash.cloudflare.com/sign-up> and sign up with an email and password. **No credit
   card is asked for, and you don't need one.** Verify your email.
2. In the dashboard, open **Workers & Pages** (left sidebar, under *Compute*). The first time, Cloudflare
   asks you to pick your free **workers.dev subdomain** (e.g. `elad-games` →
   `*.elad-games.workers.dev`). Pick one. If it doesn't ask, it's under *Workers & Pages → Settings*
   ("Subdomain").
3. Stay on the **Free** plan. Never click "Upgrade" / "Workers Paid": nothing here needs it.

### 2. Get your Account ID and an API token
1. **Account ID**: on the *Workers & Pages* overview page, it's shown on the right side
   ("Account ID"), or in the URL `dash.cloudflare.com/<ACCOUNT_ID>/...`. Copy it.
2. **API token**: top-right profile icon → **My Profile → API Tokens → Create Token** → use the
   **"Edit Cloudflare Workers"** template → *Account Resources*: your account → *Zone Resources*:
   "All zones" is fine (you have none) → **Continue → Create Token**. Copy the token (it's shown once).

### 3. Add four secrets to the GitHub repo
GitHub → this repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| `CLOUDFLARE_ACCOUNT_ID` | the account id from step 2 |
| `HUB_PASSCODE` | the passcode your friends will type (e.g. `pufferfish42`) |
| `HUB_DAILY_SECRET` | any long random string, e.g. from <https://www.random.org/strings/> (keep it secret: it decides the daily answers) |

### 4. Deploy
Merge to `main` (or push to it). **Actions → Deploy** runs the tests, builds, deploys and sets the
passcode and daily secret. When it's green, open
`https://daily-game.<your-subdomain>.workers.dev` and send that link plus the passcode to your friends.

You can re-run a deploy any time from **Actions → Deploy → Run workflow**.
GitHub Actions is free for this (private repos get 2,000 free minutes/month; a deploy takes ~2 min.
Without a payment method on GitHub, it can't charge you, it just stops).

### Alternative: deploy from your own computer
```bash
npm ci
```
```bash
npx wrangler login
```
```bash
npm run deploy
```
```bash
npx wrangler secret put PASSCODE
```
```bash
npx wrangler secret put DAILY_SECRET
```

### Changing the passcode
Update the `HUB_PASSCODE` GitHub secret and re-run the Deploy workflow (or `npx wrangler secret put
PASSCODE`). Everyone is logged out and has to type the new one. Profiles and stats are kept.

---

## Free-tier budget (why this stays at $0)

| Workers Free limit (per day) | What 6 friends use |
|---|---|
| 100,000 Worker requests | a few hundred (static files are free and don't count) |
| 100,000 Durable Object requests | a few hundred to a few thousand (WebSocket messages count 1 per 20) |
| 13,000 GB-s Durable Object duration | tiny: sockets use the Hibernation API, timers use alarms |
| 5 GB SQLite storage / 100k rows written | kilobytes / hundreds of rows |

If a limit were ever hit, Cloudflare returns errors until the daily reset. It never bills you on the Free plan.

---

## Local development

```bash
npm ci
```
```bash
cp .dev.vars.example .dev.vars
```
```bash
npm run dev
```
Open <http://localhost:5173>. The local passcode is `letmein` (from `.dev.vars`). Everything (Worker,
Durable Objects, SQLite) runs locally; no Cloudflare account is needed.

```bash
npm test
```
runs the unit tests and the Workers integration tests (in the real `workerd` runtime).

**Faking several players:** every browser profile has its own `localStorage`, so each one is a different
player. Use a normal window, an incognito window, and a second browser (or Chrome profiles), and pick
or create a different player in each.

---

## Adding content

- **Rare Answers / Pass the Puffer prompts** (shared bank): edit the text files in `scripts/rare-prompts/`
  (`== id | emoji | Prompt text`, then lines `1: common, answers` … `6: rarest|alias`), then run
  `node scripts/build-rare-prompts.ts`. It rejects duplicates and writes
  `worker/games/rare/data/prompts.json` (server-only). Pass the Puffer uses prompts with 30+ answers.
  ⚠️ Adding prompts reshuffles *future* daily picks. Games already started keep their prompts, but deploy
  additions just after midnight (Jerusalem time) so everyone gets the same set that day.
- **Champions**: `NODE_USE_ENV_PROXY=1 node scripts/build-champions.ts` (drop `NODE_USE_ENV_PROXY` on
  your own computer). It reads Riot Data Dragon, the League of Legends Wiki (Module:ChampionData) and
  Riot Universe, then writes `worker/games/champ/data/champions.json`, `shared/games/champ/roster.json`
  (names + ids only) and `docs/champion-data-report.md` (every disagreement or guess, for review).
  The same reshuffle warning applies when new champions are added.
- **Wordle words**: `worker/games/wordle/data/answers.json` (answers, server-only) and
  `shared/games/wordle/guesses.json` (all valid guesses). Regenerate from the open word lists with
  `node scripts/build-wordlists.mjs <enable1.txt> <scowl/final>` (see the script header).
- **Mind Meld** uses the Rare Answers prompt bank (its daily never repeats that day's Rare Answers prompts).
- **Guesstimate questions**: `scripts/guess-questions.txt` (`emoji | question | answer | unit`, positive
  numbers only), then `node scripts/build-guess-questions.ts` → `worker/games/guess/data/questions.json`.
  Same reshuffle warning as the prompts.
- **Odd One Out grids**: `scripts/odd-words.txt` (`emoji | Category | 16 comma-separated words`), then
  `node scripts/build-odd-words.ts` → `worker/games/odd/data/words.json`.
- **Dial In scales**: edit `worker/games/dial/data/spectrums.json` (`{"left": "Cold", "right": "Hot"}`).
- See [CLAUDE.md](./CLAUDE.md) for the architecture.

## Licences
Code: yours. Word lists: ENABLE (public domain) + SCOWL (permissive, see
`worker/games/wordle/data/LICENSE-wordlists.txt`). Fonts: Inter and Lilita One (SIL Open Font
License, self-hosted). Icons: Lucide (ISC). Sounds are synthesised in the browser (no audio files).
Champion names and icons: Riot Games Data Dragon (League of Legends is a trademark of Riot Games; this
private fan project isn't endorsed by Riot).
