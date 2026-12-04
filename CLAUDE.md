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
scripts/           data builders (word lists, later champions)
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
CI: `.github/workflows/deploy.yml` tests on PRs, deploys on push to `main` (needs repo secrets, see README).
