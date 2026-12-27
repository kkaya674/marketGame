# marketGame — Frontend SPA (Türkçe, API contract v1)

Static, build-free single-page app for the Electricity Market Simulation Game.
No npm install, no bundler, no CDN, no external fonts or images — only vanilla
ES modules, hand-written CSS and inline SVG. Served by FastAPI from the same
origin as the API.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Shell document: `#app`, `#toast-region`, `#modal-root`; loads `./styles.css` and `./app.js` as a module. |
| `styles.css` | Design system + every component ("night-shift trading desk": ink/graphite, amber + teal accents, serif display + mono data). |
| `app.js` | Entry module: session, hash router, data loading, polling, event delegation, form validation, API orchestration. |
| `static/api.js` | Fetch wrapper + the full endpoint map for `/api/v1` (Bearer token, `detail` error extraction, 401 hook). |
| `static/state.js` | Single mutable store + factories (`createGameState`, `createBidForm`, …) and constants. |
| `static/views.js` | Pure view templates (auth, lobby, game dashboard, sections). All dynamic values pass through `esc()`. |
| `static/charts.js` | Inline SVG charts: turn results (MCP + demand + accepted generation), price history (avg MCP per turn with min–max band), sparkline, decorative art. |
| `static/ui.js` | Toasts (`aria-live`), accessible modal dialogs (help + confirm with focus trap), reduced-motion helper. |
| `static/format.js` | `Intl.NumberFormat`/`Intl.DateTimeFormat` helpers (`tr-TR`), domain labels (TR), number parsing, escaping. |
| `static/icons.js` | Inline SVG icon set + brand logomark/wordmark. |

Hosting convention the backend implements: `GET /` → `index.html`,
`GET /styles.css`, `GET /app.js`, `GET /static/{file}` → `frontend/static/{file}`,
SPA fallback to `index.html` for unknown non-API paths. All references inside
the app are relative (`./static/...`).

## Routes (hash based, survive refresh)

- `#/login`, `#/register` — auth tabs (redirect to `#/lobby` when logged in; deep links are resumed after login).
- `#/lobby` — game list, create game, quick guide, empty-state onboarding.
- `#/game/{id}` — game dashboard: hero, master controls, KPI tiles, players, portfolio, bidding, market results, events, leaderboard & performance.
- Unknown routes → `#/lobby` (logged in) or `#/login`, with `history.replaceState` so Back does not loop.

## API endpoints consumed (all under `/api/v1`)

- Auth: `POST /auth/login` (form-urlencoded), `POST /auth/register`, `GET /auth/me`
- Games: `GET /games`, `POST /games/create`, `GET /games/{id}`, `GET /games/{id}/players`,
  `POST /games/{id}/join`, `POST /games/{id}/start`, `POST /games/{id}/advance_turn`,
  `GET /games/{id}/events?turn=`, `GET /games/{id}/my-player`
- Market: `POST /market/bids/submit`, `GET /market/bids?game_id=&status=active|all`,
  `DELETE /market/bids/{bid_id}`, `PATCH /market/bids/{bid_id}`, `GET /market/results?game_id=&turn=`
- Analytics: `GET /analytics/system_stats?game_id=`, `GET /analytics/leaderboard?game_id=&sort_by=`,
  `GET /analytics/player_performance?game_id=`, `GET /analytics/price_history?game_id=&turns_back=10`

## Behaviour notes

- **State**: one store (`state`) rendered by full re-render of `#app`. Focus, caret
  position and typed values are captured and restored around every render, and a
  failed bid validation re-validates live while keeping focus. Toasts and modals
  live outside `#app` so they are never torn down by a refresh.
- **Polling**: every 15 s while the tab is visible on lobby/game pages; skipped
  while a modal is open, a form control is focused, or a mutation is pending.
  Timers are cleared on route change/logout/session expiry.
- **Sessions**: `{access_token, user}` in `localStorage` under
  `marketgame.session.v1`. Any 401 on an authenticated request clears the session,
  remembers the current deep link, shows a toast and redirects to `#/login`.
- **Bidding**: client mirrors contract rules (1–10 blocks, ascending prices, qty ≥ 1,
  price 0–500, total ≤ capacity) and additionally surfaces a soft warning when the
  total exceeds capacity × availability. Editing loads the bid back into the form
  and submits via `PATCH /market/bids/{id}`.
- **Security**: no dynamic HTML from user/server data — every interpolation goes
  through `esc()`; inputs are bound via `value` attributes, toasts use `textContent`.
- **Accessibility**: semantic landmarks/headings, labelled controls, `aria-invalid`
  + `aria-describedby`, `aria-pressed` hour grid, focus-trapped dialogs with
  Escape + focus restore, visible focus rings, `aria-live` toasts, charts with
  `role="img"` summaries plus a `<details>` data table, `prefers-reduced-motion`
  support, skip link, 390 px responsive layout.
- **Design tokens**: see `:root` in `styles.css` (`--bg`, `--amber`, `--teal`, type
  stacks, radii, shadows). Charts use the same colors.

## Quick checks

```bash
node --check app.js
for f in static/*.js; do node --check "$f"; done
```

Runtime verification during development used a disposable mock of contract v1
served through a local Node server plus Playwright (Chromium) flows at 1440 px and
390 px; the mock is not part of this folder.
