# marketGame — Frontend SPA (Türkçe / English, API contract v1)

Static, build-free single-page app for the Electricity Market Simulation Game.
No npm install, no bundler, no CDN, no external fonts or images — only vanilla
ES modules, hand-written CSS and inline SVG. Served by FastAPI from the same
origin as the API. Bilingual by design: **Türkçe (default)** and **English**,
switchable instantly on the auth screen and in the app header.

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
| `static/format.js` | Locale-aware `Intl.NumberFormat`/`Intl.DateTimeFormat` helpers (`tr-TR` / `en-GB`), dictionary-driven domain labels, decimal parsing (`,` and `.`), escaping. |
| `static/i18n.js` | The single TR/EN dictionary (identical key set), language state (`localStorage` key `mg_lang`, default `tr`), `t()` interpolation, deferred messages, translation of known backend `detail` errors and event description patterns. Self-contained, no imports. |
| `static/icons.js` | Inline SVG icon set + brand logomark/wordmark. |
| `scripts/check-i18n.mjs` | Dependency-free check: TR/EN key parity, duplicate/empty keys, unresolved `t('key')` references, hardcoded-Turkish leak scan. |
| `scripts/test-i18n.mjs` | Dependency-free unit checks for locale formatting, decimal parsing, backend error/event translation and deferred messages. |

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

## Languages (Türkçe / English)

- **Selector**: `Türkçe` / `English` toggle buttons (`aria-pressed`, `role="group"`) on
  the auth card (`#/login`, `#/register`) and in the app header on every route
  (compact `TR` / `EN` labels in the ≤640 px header; the accessible name stays the
  full language name).
- **State**: default `tr` when nothing is stored; an explicit choice is persisted in
  `localStorage` (`mg_lang`) and restored on the next visit. Switching re-renders the
  current route instantly — no reload, session and typed form values survive — and
  updates `<html lang>`, `document.title`, the meta description and the skip link.
- **Copy**: every user-facing string is looked up from `static/i18n.js` via `t(key)`
  at render time (nav, buttons, labels, placeholders, validation, empty/loading/error
  states, toasts, confirm modals, status/role/severity/event labels, help panel, table
  headers, chart titles/axes/legends/tooltips, aria-labels). Brand name `marketGame`,
  generator names and user data are intentionally left as-is; units (`MW`, `MWh`,
  `€/MWh`, `MCP`) are language-neutral. The only static copy outside the JS dictionary
  is the bilingual `<noscript>` notice in `index.html` (JS is off there).
- **Formatting**: `Intl` with `tr-TR` (`€1.234,56`, `%35,0`) or `en-GB`
  (`€1,234.56`, `35.0%`); dates follow the same locale.
- **Bid inputs**: both `,` and `.` are accepted as the decimal separator in both
  languages and are normalized to a JSON number (serialized with `.`) before the
  request; edit mode pre-fills using the active locale's decimal mark.
- **Backend strings**: known `detail` errors — including FastAPI/Pydantic 422 validation
  details (`field: String should have at most N characters`, `Field required`, …), role
  and business-rule errors and the demand-service error — plus the stable event
  description patterns (`Demand volatility detected: max ±X%`,
  `Generator NAME (TYPE) entering maintenance for N turns`, `Turn N processed: …`) are
  translated into both languages; unknown messages fall back to the raw server text.
  Validation and backend errors are stored as deferred messages (raw numbers and status
  keys are formatted at render time), so switching language re-translates visible errors
  too. Visible toasts and the bid edit banner are likewise re-rendered on switch.
- **Form limits**: register accepts 6–72 character passwords, matching the backend
  schema's 72-character maximum, so a too-long password is a localized client-side error
  instead of a server 422.
- **Checks**:

```bash
node frontend/scripts/check-i18n.mjs   # key parity + references + leak scan
node frontend/scripts/test-i18n.mjs    # formatting / translation unit checks
```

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
for f in static/*.js scripts/*.mjs; do node --check "$f"; done
node scripts/check-i18n.mjs
node scripts/test-i18n.mjs
```

Runtime verification during development used disposable mocks of contract v1
served through a local Node server plus Playwright (Chromium) flows at 1440 px and
390 px, in Turkish and English; the mocks and browser scripts are not part of this
folder.
