# CLAUDE.md: Daily Game Hub

A private game hub for ≤6 friends (+1 guest): solo, async **daily challenge**, and **live rooms**,
with a shared scoreboard. English only.

## 🚨 Hard rule: $0, forever
- Only the **Cloudflare Workers Free plan**: Workers, static assets, **SQLite-backed** Durable
  Objects (`new_sqlite_classes` in migrations), DO alarms, hibernatable WebSockets. Free `*.workers.dev` URL.
- **Never** add anything that needs Workers Paid, a credit card, a paid domain, or any paid API/service
  (no LLM APIs, no paid DBs/auth/fonts/sounds). Answer checking uses our own JSON data files.
- Assets must be free/open-licensed (OFL fonts self-hosted via @fontsource, Lucide icons, synthesised
  WebAudio sounds, CC0 if files are ever added). Riot Data Dragon CDN is allowed for champion icons.
- Stay far inside free limits: **no polling** (push over WebSockets), use the **Hibernation API**
  (`ctx.acceptWebSocket`, `setWebSocketAutoResponse` for pings), use **alarms not setTimeout** in DOs,
  batch writes.
- If a change would cost money, stop and ask the user first.

## Stack
Vite 8 + React 19 + TypeScript + Tailwind v4 (`@utility` for custom classes), wouter, zustand, motion,
lucide-react. Worker + DOs via `@cloudflare/vite-plugin` (`npm run dev` runs everything locally).
Tests: Vitest 4 (unit, node) + `@cloudflare/vitest-plugin` (integration, real workerd).
`.npmrc` sets `legacy-peer-deps` (works around an npm resolver bug with the vitest plugin's peers).

## Layout
```
shared/            isomorphic code: day.ts (Jerusalem day keys), rng.ts (seeded hash/PRNG, daily picks),
                   scoring.ts (head-to-head points), protocol.ts (API types), games/<id>/{meta,logic}.ts,
                   games/index.ts (ALL_GAMES metadata list)
worker/            index.ts (router + auth), auth.ts, group-do.ts (GroupDO), room-do.ts (RoomDO),
                   games/<id>/server.ts + data/*.json (SERVER-ONLY content), games/registry.server.ts
src/               React client: app/ (pages), components/, lib/ (api, hub socket, store, sound, share),
                   games/<id>/client/, games/registry.client.ts
test/unit          pure logic tests (node)        test/integration  Worker/DO tests (workerd)
scripts/           data builders (word lists, rare-prompts/*.txt → prompts.json, champions)
```
Path aliases: `@shared/*` → `shared/*`, `@/*` → `src/*` (client). Worker code uses relative imports.

## Architecture
- **GroupDO** (single instance `idFromName('main')`), SQLite tables: `profiles`, `sessions` (server-side
  game state per play; daily = unique per day/game/profile), `matches`, `results` (place, points, field
  size, display, summary JSON), `meta`. Called from the Worker via **RPC** methods. Also hosts the
  hibernatable **hub socket** (`/api/hub/ws`): presence + `refresh` pushes.
- **RoomDO** (one per 4-letter room code, `worker/room-do.ts`): lobby (ready, host options, kick,
  host migration), hosts any `LiveGame` engine, persists state after every change, ONE alarm for all
  timers (engine `nextWake`, reconnect grace: lobby 30 s / game 60 s, idle expiry 2 h). Reconnect = same
  profile re-opens `/api/room/:code/ws` and gets the full state. Late joiners spectate until the next
  game. On game end it scores placements and calls `GroupDO.recordLiveMatch`; it keeps the hub's open-room
  list fresh via `GroupDO.roomUpdate`. Protocol types: `shared/room.ts`.
- Errors thrown in DOs use `ApiError(status, msg)` → message `"409::text"`, decoded by the Worker router.
- **Auth**: shared passcode → HMAC-signed token (localStorage, `Authorization: Bearer`; `?token=` for
  WebSockets). No cookies. Profile = `X-Profile-Id` header. Keep identity behind `src/lib/store.ts`
  so a Discord identity provider can replace it later.
- **Secrets** (`wrangler secret`): `PASSCODE`, `DAILY_SECRET`. Local: `.dev.vars` (copy `.dev.vars.example`).

### Server is the authority / no spoilers
- Answers live only in `worker/games/<id>/data` and are picked with
  `dailyIndex/dailyPicks(n, DAILY_SECRET, gameId, day)`. Never import worker data from `src/`.
- `PuzzleGame.view()` must not include the answer until `isDone`. Responses before finishing must
  not contain it (there's a test for this).
- Others' results (`/api/play/:game/results`) are locked until the requester has finished today's daily.

### Live friend progress (user requirement: every game where possible)
Every game shows friends' progress **live, spoiler-free** while they play: `PuzzleGame.progress(state)`
returns e.g. Wordle colours without letters; GroupDO pushes it on each move (`{type:'progress'}` on the
hub socket) and `/results` includes it even while locked. Client renders it with `ClientGame.Progress`.
Live rooms show the equivalent in their own view. Ranks/times/answers still unlock only when you finish.

### Daily
- Day = `dayKey()` in **Asia/Jerusalem**; weeks run **Sunday–Saturday**.
- Daily picks walk a secret-seeded permutation so nothing repeats until the list is used up.
- **Never change `hash32` / `mulberry32` / `dailyIndex`.** That would reshuffle everyone's dailies
  (golden-value tests guard this).

### Scoring
`points = 1 + players beaten` (ties split evenly; failed/DNF = 0, ranked last). Daily matches are
re-ranked on every finish. Live matches: `pointsFromPlacementGroups`. Solo = stats only, 0 points.
Guest (`id = 'guest'`) is ranked in matches but excluded from leaderboards/streaks/champion.
Champion of the week = top weekly points of the previous Sun–Sat week (tiebreak: wins).

## Game plugin contract (adding a game = one folder per side + register)
1. `shared/games/<id>/meta.ts` (`GameMeta`: id, name, emoji, color, modes, min/max players, minutes)
   and `logic.ts` (pure types/feedback/scoring, no answers). Add the meta to `shared/games/index.ts`.
2. `worker/games/<id>/server.ts` implementing `PuzzleGame` (`worker/games/types.ts`):
   `generateDaily({secret, day})`, `generateSolo(rng)`, `initState`, `move`, `isDone`, `view`, `result`
   (`sortKey` lower-is-better; elapsed time is appended automatically) and `progress` (spoiler-free).
   Live games implement `LiveGame` instead/as well: a pure reducer `init / action / tick / nextWake /
   removePlayer / view(state, viewer, now) / outcome`. Never put secrets (e.g. the puffer fuse) in `view`.
   Register in `worker/games/registry.server.ts` (`puzzleGames` / `liveGames`).
3. `src/games/<id>/client/index.ts` exporting a `ClientGame` (`meta`, lazy `Play`, `Summary` for
   side-by-side reveals, `Progress`, lazy `Live` + `LobbyOptions` for live games). Register in
   `src/games/registry.client.ts`. Lobby/results screens are generic (`src/app/RoomPage.tsx`).
   Typed answers: use `shared/fuzzy.ts` (`buildIndex`/`findAnswer`/`sameAnswer`; data uses `"a|alias"`).
4. Content in `worker/games/<id>/data/*.json` so more can be added without code changes.
5. Tests: determinism + scoring + "no answer leak" for the new game.

## Conventions
- TypeScript strict; no `any` in shared/worker code except at JSON boundaries.
- Relative URLs only on the client (`src/lib/api.ts`: `API_BASE`, `wsUrl`, `externalUrl`). That keeps the
  app ready to become a Discord Activity later (iframe, proxied URLs). Don't build that yet.
- Mobile-first, dark theme, satisfying animations, every sound goes through `sfx` (respects mute).
- Commit after each working step with clear messages; run `npm run typecheck && npm test` first.

## Commands
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build` · `npm run deploy` (local deploy)
CI: `.github/workflows/deploy.yml` runs typecheck + tests on PRs and pushes; its deploy job is **skipped**
until `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` GitHub secrets exist (they don't yet).

---

## 📍 Project status (updated end of Phase 4 build, not yet merged/deployed)

**Live:** https://daily-game.elad860.workers.dev (Cloudflare account subdomain `elad860`, Worker
`daily-game`, Free plan). Worker secrets `PASSCODE` and `DAILY_SECRET` are set on Cloudflare. The user
knows the passcode. **Never write the passcode, the daily secret or any API token into this (public) repo.**
**Do not change `DAILY_SECRET`**: that would change today's answers and log everyone out.

**Git:** Phases 1–3 are merged to `main` (PR #1, #2, #3). Phase 4 is on branch
`claude/vibrant-goodall-2tig64` (pushed, not merged). Start each new phase on a fresh branch from
`main`; ask the user before merging. Last deploy: end of Phase 3 (Phase 4 games are NOT live yet).

**How deploys are done (from a Claude Code cloud session):**
- The session must run in the personal cloud environment **"daily-game"**. It allows `api.cloudflare.com`,
  `daily-game.elad860.workers.dev` and the champion data hosts (`ddragon.leagueoflegends.com`,
  `wiki.leagueoflegends.com`, `universe-meeps.leagueoflegends.com`); the Default environment blocks them.
- The Cloudflare API token must reach wrangler as the `CLOUDFLARE_API_TOKEN` **environment variable**.
  At the start of a deploy, check `echo ${CLOUDFLARE_API_TOKEN:+set}`. If it isn't set, ask the user to add
  it as an environment variable of the "daily-game" environment (then restart/new session). Never ask
  them to paste it in chat and never commit it.
  Do **NOT** save it as a *Network secret* for `api.cloudflare.com` (`request_credential`): the proxy then
  overwrites EVERY `Authorization` header to that host, including the short-lived upload JWT wrangler uses
  for `/workers/assets/upload`, so the deploy fails with `401 Unauthorized` on asset upload. If such a
  network secret exists, the user has to remove it in the environment settings. Best: the user adds
  `CLOUDFLARE_API_TOKEN` as an environment variable of the "daily-game" environment (Settings → Edit).
  Account ID: `6443d7ee67e6dae95386953e7e3e40fc` (not secret).
- Deploy: `npx vite build && npx wrangler deploy` with `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `WRANGLER_SEND_METRICS=false` in the env. Then smoke-test the live URL **without creating profiles or
  rooms** (real friends use it): `POST /api/login` with a wrong passcode → 401, page loads → 200.
- This sandbox can't set GitHub Actions secrets (proxy blocks those API paths). Only the user can add them.

### Done
- [x] **Phase 1**: scaffold, passcode + profile picker (6 + guest), hub home, GroupDO, Wordle solo +
  daily (spoiler-free side-by-side results), scoring, leaderboards (day/week/month), streaks, champion of
  the week, profile stats, sounds + mute, share text, README deploy guide, CI workflow.
- [x] **Live friend progress** (user request): Wordle colours/tries of friends, live, while playing.
- [x] **Phase 2**: RoomDO (lobby, ready, host options/kick/migration, reconnect, spectators, alarms,
  results → leaderboard, open rooms on hub), Pass the Puffer (40 categories), `shared/fuzzy.ts`.
  Tests: 35 passing (unit + workerd integration incl. 3-player disconnect/reconnect).
- [x] **Phase 3** (merged + deployed):
  - **Rare Answers** (`rare`: daily, solo, live). Prompt bank `worker/games/rare/data/prompts.json` is
    built from `scripts/rare-prompts/*.txt` by `node scripts/build-rare-prompts.ts` (102 prompts,
    ~14.8k tiered answers; the spec asked for ~150, so more can be added). `worker/games/rare/prompts.ts`
    (`matchAnswer`, `examples`, `dailyPromptIds`) is the reusable layer for Mind Meld. Daily state copies
    `promptIds`; the server records `servedAt` and late answers count as a miss. Unknown answers can be
    retried while time remains; only a timeout scores 0. The group twist (×½ / +25%) is applied by the
    optional `PuzzleGame.groupAdjust`, which `GroupDO.rescoreMatch` calls on every finish. Live engine:
    `worker/games/rare/live.ts`. Live rooms avoid today's daily prompts (`LiveCtx.avoid`).
  - **Champion-dle** (`champ`: daily, solo). Data from `NODE_USE_ENV_PROXY=1 node scripts/build-champions.ts`
    (Data Dragon + LoL Wiki Module:ChampionData + Riot Universe, cached in `.cache/`). It writes
    `worker/games/champ/data/champions.json`, the public `shared/games/champ/roster.json` (names/ids only)
    and `docs/champion-data-report.md` (disagreements and inferences for the user to review). State
    copies the answer id at start. There is no guess limit (cap 30). Progress = verdict colours only.
  - **Pass the Puffer rebuilt** (user wasn't happy with v1; Krillion-style): same prompt for everyone, take
    turns answering before a visible fuse that shrinks with every pass; a wrong or repeated answer costs
    time only; the fuse running out costs a life; rare answers fill a meter that grants extra lives
    (`METER_GAIN` by tier); last player standing wins. Uses the Rare Answers bank (prompts with 30+ answers).
    Host options: lives 1–5, fuse speed chill/normal/fast. The old `categories.json` and challenge/vote
    flow are gone.
  - `PuzzleGame.move/view` now get `ctx: { now }` (server time for timed games).
  - Tests: 53 passing (unit + workerd integration).

- [x] **Phase 4** (built + tested on the branch; awaiting the user's OK to merge + deploy). The user
  picked Mind Meld, Guesstimate and "Dial In / Odd One Out" (built both):
  - **Mind Meld** (`meld`: daily, live). Rare Answers prompts; any non-empty answer counts (list answers
    are canonicalised, others fuzzy-matched via `meldMatch`/`meldGroups` in `shared/games/meld/logic.ts`).
    1 pt per friend with the same answer; daily is untimed (5 prompts, `meldDailyIds` never overlaps
    today's Rare Answers prompts) and re-scored through `groupAdjust`.
  - **Guesstimate** (`guess`: daily, solo, live). Bank `scripts/guess-questions.txt` →
    `node scripts/build-guess-questions.ts` → `worker/games/guess/data/questions.json` (149 questions).
    `points = round(100·(1 − min(1, |log10(g/a)|))²)`; `parseGuess` accepts 2.5k / 3 million / 4e19 /
    a trailing unit. Daily = 5 questions × 30 s, server-timed like Rare Answers; each answer is revealed
    once that question is guessed (never before).
  - **Odd One Out** (`odd`: live 3–6). Grids `scripts/odd-words.txt` → `node scripts/build-odd-words.ts`
    (38 × 16 words). intro → clues in turn (1–2 laps) → vote (ties = escape) → odd one out's steal guess
    → reveal. Points in `ODD_POINTS`. Clues revealing the word are refused for the crew only.
  - **Dial In** (`dial`: live 2–6). 80 scales in `worker/games/dial/data/spectrums.json`; Tuner sees the
    target 2..98, bands 3/8/14/20 → 4/3/2/1, Tuner scores the guessers' average. SVG dial in
    `src/games/dial/client/Dial.tsx`.
  - Live rooms now avoid ALL dailies' content: `worker/games/daily-avoid.ts` (`LiveCtx.avoid`).
  - Shared helpers: `worker/games/placements.ts`, `src/lib/usePuzzle.ts`, `src/components/Choice.tsx`.
  - Tests: 107 passing. Browser play-tested locally with 3 players (all 4 games).

### Open feedback (ask the user at the start of the next chat)
- Phase 4: merge + deploy? Then play-test feedback on the four new games.
- Phase 3 games: the user hadn't play-tested them yet (puffer v2 feel especially).
- Kindred stays "Female" (user's decision). `docs/champion-data-report.md` still awaits their review.
- Rare Answers has 102 prompts (spec: ~150). More can be added via `scripts/rare-prompts/*.txt`.

### Not built (Phase 4 option the user didn't pick)
Order Up (daily; sort 6 items, 3 submits with Wordle-style slot feedback).

### Gotchas learned so far
- npm: keep `.npmrc` `legacy-peer-deps=true` (otherwise `npm i` crashes with `edgesOut`).
- Tests use `@cloudflare/vitest-plugin` (the old `vitest-pool-workers` is deprecated). Test env typing:
  `test/env.d.ts`. To poke DO internals in tests: `(runInDurableObject as any)(stub, (inst: any) => ...)`
  then `runDurableObjectAlarm(stub)`.
- Tailwind v4: custom classes must be `@utility name { ... }` in `src/index.css` (not `.name {}`).
- Errors thrown inside DO RPC lose custom fields → `ApiError` encodes `"status::message"`.
- `wrangler deploy` after `vite build` uses the redirected config in `dist/daily_game/wrangler.json`.
- Local e2e: `npm run dev` (port 5173, passcode `letmein` from `.dev.vars`), wipe local data with
  `rm -rf .wrangler/state`. Playwright is preinstalled; in ESM scripts load it with
  `createRequire(import.meta.url)('playwright')`. Use several browser contexts = several players.
- Adding a DO class later needs a new migration tag (`v2`, `new_sqlite_classes`); never edit `v1`.
- Node 22 runs the `.ts` builder scripts directly. In this sandbox `fetch` needs `NODE_USE_ENV_PROXY=1`.
- Adding prompts or champions changes the list length, which reshuffles FUTURE daily picks (`dailyPicks`
  walks a permutation of the list). Games in progress keep their picks because state copies them. Ship
  additions just after midnight Jerusalem time.
- Champion species are grouped for fairness (vastayan tribes → Vastaya, golems → Golem, …); see the
  `SPECIES` map in the builder. "Runeterra" = unaffiliated champions.
