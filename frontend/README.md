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
- Market: `POST /market/bids/submit`, `POST /market/bids/bulk` (Daily Table bulk save:
  `{game_id, generator_id, market_type: "day_ahead", rows: [{delivery_hour, blocks: [{quantity_mw, price_eur_per_mwh}]}], cancel_hours: [..]}` → `{saved, cancelled, saved_count, cancelled_count}`),
  `GET /market/bids?game_id=&status=active|all`,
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
  request; edit mode pre-fills using the active locale's decimal mark. Prefill is
  precision-preserving and never uses exponent notation (e.g. `1e-7` → `0,0000001` /
  `0.0000001`), so stored values round-trip exactly.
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

## Daily Table — bulk bid entry (TES-80)

The bid form card has a segmented tablist under its head: **Tek saat / Single hour**
(the original form, selected by default) and **Günlük Tablo / Daily Table**, a 24-row
order-blotter table for entering, editing and cancelling all delivery hours of the
selected generator in one save. Both tabs share the generator selector, generator
context line, lock notices and (single-mode) edit banner; switching tabs never resets
either draft. In table mode the bid card widens to `col-8` and the bid book moves to
`col-4` (both stack at ≤1040 px; single mode keeps `col-6 / col-6`).

- **Rows & states**: each row is `Saat 01..24` / `Hour 01..24` + quantity (MW) + price (€/MWh) + a
  clear-row button. The hour spine carries a text micro-label + tooltip and the row a
  3 px rail: `Aktif / Active` (teal, single-block baseline unchanged), `Değişti /
  Changed` (amber, baseline edited), `Yeni / New` (amber, new row or multi-block row
  filled in), `Çok bloklu / Multi-block` (multi-block baseline, inputs left blank —
  never flattened or cancelled), `İptal / Cancel` (red, single-block baseline emptied →
  `cancel_hours`), `Hata / Error` (red, cell errors shown). Errors appear only after
  the row is left, pasted, filled down or after a save attempt; partial rows flag the
  empty counterpart (`Fiyat gerekli` / `Miktar gerekli`). `aria-invalid` +
  `aria-describedby` point at the cell error/warning or the multi-block footnote.
- **Prefill & sync**: baseline comes from `g.bids` (active `day_ahead` bids of the
  selected generator): one block → prefilled + `Aktif`; >1 blocks (or 0) → blank +
  `Çok bloklu`; none → blank. The table reconciles on load/poll, after single-form
  saves/cancels, after bulk saves and on generator switch. Rows the user typed into
  (`touched`) are never overwritten by a silent refresh — clean rows update from
  server data. Switching the generator with unsaved table edits asks for confirmation
  (`confirm.bulkGenSwitch.*`), in either mode; editing a bid that belongs to a
  different generator from the bid book asks through the edit-specific confirmation
  (`confirm.bulkGenEdit.body`) before switching to Single hour. Confirming discards
  the old generator's drafts immediately (so later edits or generator changes do not
  prompt again); same-generator edits keep the table drafts, so drafts are never
  silently discarded.
- **Payload diff**: `rows` = every complete row that is new, differs from its
  single-block baseline, or was explicitly filled on a multi-block row (one block per
  hour); `cancel_hours` = single-block baseline rows emptied completely. Unchanged
  prefilled rows, untouched multi-block rows and partial rows are never sent. `POST
  /market/bids/bulk`; on success the baseline becomes the saved state, a toast reports
  saved/cancelled counts and the game reloads silently while staying in table mode.
  Server 400/422/500 errors show the localized banner at the top of the form and
  preserve all inputs.
- **Totals & ticket**: a sticky ticket at the bottom of the sheet shows live totals
  (`X / 24 saat · MWh · ~€`), an error strip (`Tabloda N hata var.` + `İlk hataya git`)
  when any cell is invalid, the change summary (`N satır kaydedilecek`, `M saat iptal
  edilecek`, or `Değişiklik yok`) and the primary button. The button reads `Tabloyu
  Kaydet (N)` / `Save table (N)` where N = rows to save; cancel-only edits swap to
  `İptalleri Kaydet (M)` / `Save cancellations (M)`. It is disabled at zero changes,
  while pending (spinner + `Kaydediliyor…`) and when locked (setup/completed).
- **Spreadsheet shortcuts** (grid cells focus/select-all on entry; typing overwrites):

  | Input | Behaviour |
  | --- | --- |
  | `ArrowUp` / `ArrowDown` | same column, previous/next hour (clamped 01/24, no wrap) |
  | `Enter` / `Shift+Enter` | move down / up in the same column; never submits the form implicitly |
  | `Tab` / `Shift+Tab` | native order qty → price → next row, on into the error-strip button / save (not trapped; row clear icons are `tabindex="-1"` so the contract's qty → price → next-row cycle holds — keyboard users clear a row by emptying its two cells or with `Tümünü temizle`) |
  | `Ctrl/Cmd+D` or `Aşağı doldur` | copies the focused row's qty + price into every later hour (h+1..24); empty source → warn toast, no change; warns how many untouched multi-block rows will be replaced |
  | `Ctrl/Cmd+Enter` | save from anywhere in the table-mode card |
  | `Ctrl/Cmd+V` (paste) | Excel/Sheets paste parser (below) |
  | `Tablist` | `←` / `→` switch between the Single hour and Daily Table tabs; `Home` → Single hour, `End` → Daily Table |

- **Paste from Excel / Google Sheets**: TSV first; `;` rows when every line uses it;
  bare-comma CSV only when quote-free, uniform ≥2 fields and not ambiguous with
  Turkish decimals (`45,5` stays a single decimal column); otherwise single-column.
  A single comma row is split only when unambiguous: 3 fields with a valid hour token
  (`5,45,62`) or 2 fields where at least one is a dot decimal/non-numeric
  (`45.5,62`); `45,62` stays one decimal cell.
  - 2 columns × N rows → qty + price from the focused hour downward, regardless of
    which column is focused; extra rows past hour 24 are ignored with a warning.
  - 3 columns × N rows → hour-first (`1`–`24`, `01`, `1:00`, `Saat 05`, `Hour 5`);
    unknown hours are skipped with a warning; duplicate hours: last wins.
  - 1 column × N rows → fills only the focused column downward (clamped at 24).
  - 4+ columns → nothing is written, warning toast. Pasted blank cells clear the
    target cells (a cleared baseline row flows into `cancel_hours`); raw TSV never
    lands in an input.
- **Clear row / Clear all**: the row trash button empties both cells (baseline row →
  `İptal`, announced in the `#bulk-live` status region, focus moves to the qty cell on
  fine pointers); `Tümünü temizle` opens a confirmation modal when there is anything to
  clear (cancel note counts single-block baselines that will be cancelled on save),
  then empties all 24 rows, leaves multi-block baselines untouched and focuses
  `#bulk-qty-1`. Nothing is final until the table is saved.
- **State & files**: `createBulkBidState()` (`static/state.js`) lives at
  `state.bulkBid`: `mode`, `generatorId`, `bound`, `rows[1..24]` (raw text),
  `baseline[1..24]` (`kind: none|single|multi`, `bidId`, `blockCount`, qty/price),
  `errors[1..24]` (deferred `{key, params}` refs), `touched`, `blurred`, `attempted`,
  `pending`, `generalError`, `generatorError`, `activeCell`. It is reset on game
  switch, logout, session expiry and auth finish, and survives language switches and
  polling re-renders. `static/api.js` adds `bulkSubmit(payload)`; `static/views.js`
  renders the tablist, table, ticket and exposes `bulkRowPatch` / `bulkFooterPatch`
  for in-place DOM updates (typing patches cells, row state, ticket and button without
  a full re-render, so focus and caret stay put). Polling is skipped while a grid
  cell is focused or the bulk save is pending.
- **Design**: built from the approved order-blotter design spec (TES-83):
  `--bulk-*` surface tokens in `:root`, zebra rows + state tints + 3 px rail, sticky
  thead + sticky hour column inside a scrollable sheet (max-height 640 px desktop /
  `min(60vh, 560px)` ≤760 px), sticky ticket bar, 44 px touch controls and 16 px input
  text at ≤760 px, no horizontal page scroll down to 360 px.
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
