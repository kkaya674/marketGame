# Backend Review Report — marketGame (TES-3)

**Reviewer:** Forge (Backend Developer)  
**Scope:** full backend audit (`app/`, `main.py`, `migrations/`, `scripts/`, `tests/`, requirements, deployment config) against `API_CONTRACT.md` v1.  
**Branch:** `forge/backend-hardening`  
**Result:** 121 tests passing, 92.51% coverage (`app/`), fresh SQLite + PostgreSQL migrations verified, Docker image built and smoke-tested, real `uvicorn` + `curl` smoke passed.

> Line numbers below refer to the fixed tree. "Evidence" refers to the baseline failure/behavior and/or the new test/command output.

## Findings

| ID | Severity | File:line | What was wrong | Evidence | Status |
|----|----------|-----------|----------------|----------|--------|
| F-01 | High | `requirements.txt:17-19` | `pandapower==2.14.9` requires `scipy<1.14`, but `scipy==1.14.1` was pinned; `pip install -r requirements.txt` failed with `ResolutionImpossible`. | Baseline `_setup.log`: `ERROR: Cannot install ... pandapower==2.14.9 and scipy==1.14.1 ... ResolutionImpossible`. Fixed pin `scipy==1.13.1`; real install in `.venv` exits 0. | Fixed |
| F-02 | High | `requirements.txt:6-8` | `passlib[bcrypt]==1.7.4` resolves latest `bcrypt` (5.1.0), which is incompatible with passlib 1.7.4; `hash_password()` raised `ValueError: password cannot be longer than 72 bytes` during backend probe. | Reproduced directly with `.venv/bin/python` after fresh install. Pinned `bcrypt==4.0.1`; `hash_password`/`verify_password` verified; all auth tests pass. | Fixed |
| F-03 | High | `app/utils/jwt_utils.py:3` | `from datetime import UTC` fails to import on Python 3.10 (`ImportError: cannot import name 'UTC'`), breaking collection of the entire test suite and app startup on supported 3.10. | Baseline pytest collection error in `tests/utils/test_jwt.py`. Replaced with `timezone.utc`; token tests pass. | Fixed |
| F-04 | Critical | `app/routes/games.py:225` (`advance_turn`) | Endpoint was a TODO stub: only incremented `current_turn`; never called `TurnService`, clearing, settlement, AI bidding, events, or completion. | Baseline `app/routes/games.py:164-166` (`# TODO: Trigger market clearing...`). Route now calls `TurnService.advance_turn()` and returns the full contract response. `test_full_playable_solo_flow_with_ai` exercises 2 turns. | Fixed |
| F-05 | High | `app/services/turn_service.py:54`, `app/services/demand_service.py`, `app/models/load.py:18`, `app/models/market_result.py:18` | Hour convention mismatch: loads `0-23`, bids/AI `1-24`, `TurnService` looped `range(24)`, settlement startup cost keyed on `hour == 0`. Hour 24 was never cleared, hour 0 had no bids, and startup cost could never fire for API bids. | Baseline `TurnService` cleared `0..23` while `BidService` only allowed `1..24`; `SettlementService` used `hour == 0`. Now all layers use delivery hours `1..24` (`range(1, 25)`); schema/route validation `1..24`; tests cover hour 7 and hour 24 plus hour 0/25 rejection. | Fixed |
| F-06 | High | `app/models/bid.py:19`, `app/services/market_clearing_service.py:31`, `app/services/settlement_service.py:76`, `app/services/analytics_service.py:84` | `Bid` had no turn association. Clearing/settlement/analytics filtered only by delivery hour, so accepted bids from turn 1 would be picked up again in turn 2 (double settlement) and merit-order history mixed across turns. | Added `Bid.turn` (migration 9f3c2e1a7b64) set on submit from `game.current_turn`; clearing, settlement and merit-order filter by turn (legacy `NULL` rows tolerated for old direct-DB tests). `test_partial_fill_settlement_and_analytics`, 2-turn flow tests pass. | Fixed |
| F-07 | High | `app/services/settlement_service.py:81`, `app/services/analytics_service.py:11,239-250` | Settlement only queried `status == "accepted"`; `partially_filled` generation received no revenue/variable cost. Analytics also only counted fully accepted bids for acceptance/generation/market share. | Baseline `Bid.status == "accepted"` in both services. Now both include `("accepted", "partially_filled")`. Test: 60 MW demand with 50@25 + 50@35 bids → bid1 `partially_filled` 10 MW; revenue/variable costs, `bids_accepted=1`, generation/share and leaderboard verified. | Fixed |
| F-08 | High | `app/services/settlement_service.py:116-117`, `app/services/turn_service.py:91-111` | `cumulative_profit` was never updated (always 0), and fixed O&M was double-charged: `SettlementService` charged €100/unit/hour while `TurnService` also charged €100/unit/day. | Baseline settlement had hourly fixed cost + TurnService daily fixed cost; no `cumulative_profit` assignments. Now settlement updates `cash_balance` and `cumulative_profit`; fixed cost is charged once per online generator per turn in `TurnService` (hour 24 transaction). Transaction sum equals `cumulative_profit` in tests. | Fixed |
| F-09 | Medium | `app/services/settlement_service.py:101-108` | Startup cost was applied at `hour == 0`, which no API bid can use after standardizing to `1..24`; it also could be charged repeatedly across bids in the same hour. | Baseline `if bid.generator.startup_cost and hour == 0`. Now charged at hour 1, once per generator, and not again in later hours. `test_startup_cost_only_at_hour_one_once_per_generator` verifies -400 at hour 1 and +100 at hour 2 with one startup transaction. | Fixed |
| F-10 | High | `app/services/settlement_service.py:53-64` | Settlement was not idempotent: calling `settle_market()` twice for the same game/turn/hour credited revenue/costs twice (no guard against retries). | Added settlement-transaction existence guard; second call returns `{}` with no balance/transaction change (tested). Turn processing also runs in one transaction with `commit=False` on sub-services and rolls back on error. | Fixed |
| F-11 | High | `app/services/game_service.py:188-333`, `scripts/seed_db.py` | Seed script created 4 buses/3 lines and generators but never created `Load` rows or demand forecasts, so no demand existed and nothing cleared. Manual seeding was required to play. | Baseline `scripts/seed_db.py` had no `Load` import/rows. Game creation now provisions 4 buses / 3 lines and 24h demand for turns `1..max_turns` using the contract demand curve (55%/45% on two load buses); join/AI assignment adds starter portfolios. Seed script rewritten to use `GameService`. Test asserts 2 turns → 96 Load rows with exact curve totals and split. | Fixed |
| F-12 | High | `migrations/versions/9f3c2e1a7b64_sync_schema_transactions_power_flow_turn_columns.py`, `migrations/env.py` | Migrations were stale: `transactions` and `power_flow_results` tables were absent; `games.last_processed_turn` and `bids.turn` absent; `bids.quantity_mw`/`price_eur_per_mwh` were NOT NULL while models were nullable; `migrations/env.py` did not import the two missing models and did not normalize Postgres URLs. | Fresh SQLite `alembic upgrade head` + `alembic check` → `No new upgrade operations detected`; PostgreSQL 16 (via Docker) also upgraded cleanly and `alembic check` clean. Added revision `9f3c2e1a7b64`; fixed `d8389e46e789` to backfill `players.created_at` before NOT NULL so it is safe on non-empty PostgreSQL/SQLite tables (tested with a pre-existing player row on PostgreSQL). | Fixed |
| F-13 | High | `app/routes/auth.py:33-41`, `app/schemas.py:16` | Registration privilege escalation: `POST /auth/register` accepted any `role`, including `admin`/`gm`. | Baseline route passed `user_data.role` straight to `User`. Now only `genco` (default), `retailer`, `trader`, `tso`, `observer` may self-register; `admin`, `gm`, unknown roles → 400. `test_register_role_restrictions_and_duplicates` covers both rejection and all allowed roles. | Fixed |
| F-14 | High | `app/routes/games.py:72-88, 170-221, 225-265` | Game creation was restricted to global `admin`/`gm` (contract: any authenticated user; creator becomes GM); start required `gm` role and ≥2 pre-joined players (contract: creator/admin/gm, ≥1 human, auto-add one AI for solo human); start returned `GameResponse` instead of `{game, ai_players_added}`. | Baseline `create_game` used `require_role("admin","gm")`, `start_game` used `require_role("gm")` + `player_count < 2`, returned bare game. Implemented contract rules; `test_full_playable_solo_flow_with_ai` verifies genco creator starts alone → `AI Balanced` added, wrapper shape; two-human test verifies non-creator 403 and `ai_players_added=0`. | Fixed |
| F-15 | High | `app/routes/games.py:125-137, 116-166` | Join allowed joining after game start and did not validate player role; no starter generators were assigned, so a new player could not bid. | Baseline `join_game` only checked duplicate. Now requires `status == "setup"` (400 otherwise), validates role `genco|retailer|trader|tso`, assigns cycling starter sets `0,1,0,1` (Gas CCGT+Wind / Coal Steam+Solar). Tests cover join-after-start 400, invalid roles 400, set cycling, and generators present. | Fixed |
| F-16 | Medium | `app/routes/games.py:72-88`, `app/schemas.py:68-96`, `app/services/game_service.py:135-165` | `GameCreate.max_turns` was unvalidated/unbounded (no default 24/clamp 1..100), `network_config` was ignored, and GameDetail lacked contract fields `last_processed_turn`, `player_count`; player info lacked `username`, `is_ai`, `cumulative_profit`. | Added Pydantic clamp/default (None→24, 0→1, 1000→100), persisted supplied `network_config` JSON, added `Game.last_processed_turn` column and `Game.player_count`/`Player.username`/`Player.is_ai` properties; contract response models updated. `test_create_game_defaults_and_max_turns_clamping` covers all cases and stored network_config. | Fixed |
| F-17 | Medium | `app/services/ai_service.py:43-102`, `app/routes/games.py:202-211` | AI player creation reused a single `ai_system` user, so the `uq_game_user` unique constraint limited a game to one AI participant; AI was never auto-added on start. AI role/cash/company also did not match contract (`AI Balanced`). | Baseline `create_ai_player` queried one `ai_system` user. Now each AI player gets a unique AI user (`ai_system_N`) so multiple AIs work; start creates `company_name="AI Balanced"`, strategy `balanced`, set-2 generators. `test_ai_players_unique_and_starter_portfolios_cycle` creates two AIs in one game and verifies distinct users/IDs and portfolios. | Fixed |
| F-18 | Medium | `app/services/bid_service.py:67-137, 160-229, 232-278` | Bid validation missed contract rules: game in_progress, generator online, market_type `day_ahead` only; `modify_bid` cancelled the old bid before validating new blocks (losing the active bid on failure); ownership errors returned 400 in service as expected but route ordering/who-owns checks were inconsistent. | Added all validations and ordered checks; validation before cancel + atomic replace; PATCH can also move a bid to another generator/hour atomically. Tests cover setup-game rejection, offline generator, intraday, hour 0/25, quantity/price/order/block-count/capacity, non-owner 403, invalid PATCH keeps old active. | Fixed |
| F-19 | Medium | `app/services/bid_service.py:35-64`, `app/schemas.py:196-224`, `app/routes/market.py` | `BidResponse` omitted `generator_name`, `delivery_hour`, `blocks` and exposed only raw fields; routes used deprecated Pydantic `from_orm`; bid list had no `status=all` support or delivery-hour ordering; `POST /market/results` was missing entirely. | New `BidInfo`/`bid_to_info()` serializes exact contract shape (including blocks/generator_name/delivery_hour); no `from_orm` remains. `GET /bids` supports `status=active|all`, ordered by delivery hour; added `/market/results`. Contract flow tests assert exact keys and ordering. | Fixed |
| F-20 | Medium | `app/routes/portfolio.py:17-72` | `GET /portfolio/generators` was a stub returning `{"message": ...}` and required global genco role even for creator/admin/gm queries. | Implemented auth endpoint with `game_id` required, `player_id` optional (defaults to current user's player), owner/creator/admin/gm authorization, exact `GeneratorInfo` array. Tests cover own, creator querying AI player, unrelated user 403, missing player/game 404. | Fixed |
| F-21 | Medium | `app/services/analytics_service.py:51-360`, `app/routes/analytics.py` | Analytics gaps: no `total_market_clears` on empty stats; `player_performance` required `player_id` and excluded partial fills; price history window used `current_turn` including unprocessed turn and turn 0; merit order repeated bid-level accepted quantity per block and mixed turns; missing `/market/results` service support. | Added `get_turn_results`, turn-aware merit order with per-block accepted allocation and accurate `clearing_quantity`, last-processed-turn window for price history, partial-fill inclusion, `total_market_clears` always present, optional `player_id` defaulting to current player's player. Tests cover all analytics endpoints and empty/unknown cases. | Fixed |
| F-22 | Medium | `main.py:209-233`, `app/config/settings.py:34,58-76` | Global exception handler leaked `str(exc)` when debug was true; `DEBUG` defaulted to true. | Baseline `error: str(exc) if settings.debug`; now handler logs exception server-side and always returns `{"detail":"Internal server error"}`. `DEBUG` default false; validation errors normalized to string `detail`. `test_global_exception_handler_hides_details` verifies secret not in response body. | Fixed |
| F-23 | Medium | `app/config/settings.py:58-76` | Default JWT secret was a known constant usable in production. | Outside debug mode, empty/default/placeholder `SECRET_KEY` is replaced with `secrets.token_urlsafe(48)` and a warning is logged; `DEBUG=true` keeps the dev key. Tests verify default placeholder never signs in production mode, strong env key preserved. | Fixed |
| F-24 | Medium | `main.py:94-97`, `app/config/settings.py:34-38,84-88` | `ALLOWED_HOSTS` setting was unused; no host validation middleware. | Added `TrustedHostMiddleware` driven by `allowed_hosts_list`; default `*` keeps Railway's generated domain working, explicit comma-list restricts. Settings parsing tested. | Fixed |
| F-25 | Medium | `app/db/database.py:9-36`, `requirements.txt:30` | Railway/Heroku `postgres://` DATABASE_URL was not normalized for SQLAlchemy 2; no Postgres driver installed; no `pool_pre_ping`. | Added `normalize_database_url` (`postgres://`/`postgresql://` → `postgresql+psycopg2://`), `psycopg2-binary==2.9.10`, `pool_pre_ping=True` for non-SQLite. Unit tests cover URL variants; PostgreSQL smoke ran against real PG16 via Docker. | Fixed |
| F-26 | Medium | `Dockerfile`, `railway.toml`, `scripts/entrypoint.sh`, `.dockerignore` | No container/deploy configuration, no migration step on deploy, no healthcheck config, no `.dockerignore` (would copy `.venv`). | Added `python:3.11-slim` Dockerfile (non-root user, requirements install, gunicorn not needed), `scripts/entrypoint.sh` runs `alembic upgrade head` then `uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}`, `railway.toml` with `healthcheckPath="/health"` and startCommand, `.dockerignore`. Docker build and container smoke passed (see evidence). | Fixed |
| F-27 | Medium | `main.py:26-82` | Optional bootstrap admin env vars were not supported. | Added idempotent `bootstrap_admin()` called in FastAPI lifespan when `BOOTSTRAP_ADMIN_USERNAME/PASSWORD/EMAIL` are all set; creates role `admin` only if username/email absent. Unit test verifies creation, password hash, idempotency. | Fixed |
| F-28 | Medium | `main.py:120-204` | Static frontend hosting missing: `GET /` always JSON, no `/styles.css`, `/app.js`, `/static/...`, no SPA fallback (contract requires serving `frontend/` when present). | Implemented conditional file serving with path-traversal protection, SPA fallback for non-API GET, explicit JSON 404 for reserved prefixes (`api`, `docs`, `redoc`, `openapi.json`, `health`), JSON root fallback when frontend absent. Tests create temp frontend and verify all routes + traversal rejection. | Fixed |
| F-29 | Low | `app/__init__.py:3`, `tests/test_main.py` | Package `__version__` was `0.1.0` while `VERSION`/`pyproject.toml` are `0.2.0`; baseline test asserted `0.1.0`. | Set `__version__ = "0.2.0"`; updated test; `/health` and root return `0.2.0`. | Fixed |
| F-30 | Low | `.env.example`, `app/config/settings.py:45` | Env template had `DEBUG=True`, `DEFAULT_MAX_TURNS=30`, placeholder secret; CORS origins limited to localhost ports. | Env template now `DEBUG=false`, `DEFAULT_MAX_TURNS=24`, documents generating random `SECRET_KEY`, bootstrap admin vars and `ALLOWED_HOSTS`; default max turns 24; CORS adds `127.0.0.1` origins. | Fixed |
| F-31 | Low | `tests/services/test_market_clearing_service.py` | Flaky baseline test: 60 MW forecast (±20% → min 48) with two 50 MW bids could yield demand < 50 so the expensive bid got 0 MW, violating `bid1.accepted_quantity > 0`. | Changed fixture forecast to 70 MW (min 56 > 50) and tightened total accepted assertion to exact equality. Test is deterministic under stochastic demand. | Fixed |
| F-32 | Low | `app/services/ai_service.py:146-198` | AI price formula could exceed the 500 €/MWh validator bound if historical MCP was high, and did not cap negative/zero; noise made unit tests probabilistic. | Prices clamped to `[0, 500]` and floor `95%` marginal cost (capped); quantities capped at 99% capacity; deterministic markup keeps tests reproducible; offline generators skipped and AI bids participate in turn transaction. Existing + new AI tests pass. | Fixed |
| F-33 | Low | `app/services/analytics_service.py` / `settlement_service.py` / `turn_service.py` | `from_orm` deprecation, missing response models/OpenAPI schemas, missing game completion/last_processed_turn tracking, and missing graceful no-bid/missing-load behavior. | All routes use `model_validate`/explicit response models; `Game.last_processed_turn` updated; completion at `max_turns`; no-bid hours skipped gracefully (no MarketResult, turn still completes); missing load forecast in legacy game does not crash. Tests cover completion, no-bid turn, and missing-world game. | Fixed |
| F-34 | Medium | `app/routes/network.py`, `app/routes/financial.py`, `app/routes/portfolio.py` (stubs), `app/services/power_flow_service.py` | Network/financial routes and portfolio build/retire/maintenance routes remain placeholder stubs; power-flow optimization/congestion is not integrated into the MVP turn loop; `NetworkService.load_network_from_db` recreates a default network instead of deserializing stored JSON. | Out of MVP contract scope; stubs return 200 placeholders and do not crash (`test_deferred_stub_routes_do_not_crash`). Deferred to Plan 003/004 as documented in code docstrings. | Deferred |
| F-35 | Low | `app/models/power_flow_result.py`, `app/services/network_service.py`, `app/services/power_flow_service.py` | Pre-existing flake8 issues (bare `except`, trailing whitespace, unused imports) and no runtime errors observed; existing network/power-flow tests pass. | `.venv/bin/flake8` reports only these pre-existing style warnings in those files; changed/new files are flake8 clean. | Deferred (style) |
| F-36 | Low | `main.py` `global_exception_handler` vs HTTPException | Suspected handler swallowing `HTTPException` / returning 500 detail; verified FastAPI/Starlette dispatch keeps `HTTPException` on its own handler. Baseline issue was only detail leakage on true 500s (F-22). | Existing auth/route 400/401/403/404 tests continue to return their codes/detail; direct unit test of exception handler returns generic 500. | Verified / Fixed (leak only) |

### Verified baseline test status (before fixes)

- Fresh `.venv` install via old `requirements.txt` failed immediately (`ResolutionImpossible`); after pinning, `pip install -r requirements-dev.txt` succeeded, including `bcrypt` probe.
- Baseline pytest could not collect `tests/utils/test_jwt.py` on Python 3.10 due to `datetime.UTC`; after fixing that, baseline had 10 failures from intended contract changes (create-game role, join 201, start wrapper, advance wrapper, setup-state bid tests, turn hour 0 tests, health version 0.1.0). All updated tests now pass as part of the contract implementation.

## Verification Evidence

### 1. Dependency install (real venv)

```bash
cd repo
.venv/bin/pip install -r requirements-dev.txt
# -> Successfully installed ... scipy-1.13.1 pandapower-2.14.9 psycopg2-binary-2.9.10 bcrypt-4.0.1 ...
# exit 0
```

### 2. Full test suite + coverage

```bash
.venv/bin/pytest -q
# ======================== 121 passed, 1 warning in 59.79s ========================
# TOTAL  1897  142  93%
# Required test coverage of 80% reached. Total coverage: 92.51%
```

Post-frontend-merge review fixes (TES-12): `tests/test_main.py::test_root_endpoint` now monkeypatches `main.FRONTEND_DIR` to test the JSON root fallback when `frontend/` is absent (HTML hosting is covered by `tests/test_hosting_and_config.py`), and the ±20% stochastic demand bound assertions use a `1e-6` tolerance to avoid IEEE-754 boundary flakiness.

New/updated contract test coverage includes:
- full register → login → create game → join → start (solo + AI auto-add) → submit/replace/patch/cancel bids → advance_turn → results/clearing/merit order/events/analytics/leaderboard/price history → 2nd turn → completed → post-completion 400;
- two-human/no-AI flow: creator/admin/gm permissions, 403 for others, no-bid graceful completion, fixed costs, starter cycling;
- role rejection (`admin`/`gm`/unknown register), join roles, duplicate username/email, forged/ghost tokens;
- hour 24 clearing, hour 0/25 validation, partial fill settlement/analytics, startup once at hour 1, idempotent settlement, fixed cost not double-charged, cumulative profit;
- provisioning (4 buses / 3 lines / 24h demand for every turn / starter sets), AI unique users and multiple AIs;
- static hosting with/without frontend, SPA fallback reserved paths, traversal rejection;
- settings secret safety, allowed hosts parsing, DATABASE_URL normalization, bootstrap admin, exception detail hiding, Alembic fresh SQLite test.

### 3. Alembic

```bash
DATABASE_URL=sqlite:////tmp/forge_alembic_test.db .venv/bin/alembic upgrade head
# INFO: Running upgrade  -> 54b29d67da00, Initial database schema
# INFO: Running upgrade 54b29d67da00 -> d8389e46e789, add created_at to Player model
# INFO: Running upgrade d8389e46e789 -> 9f3c2e1a7b64, Sync schema: transactions, power_flow_results, game/bid turn tracking
DATABASE_URL=sqlite:////tmp/forge_alembic_test.db .venv/bin/alembic check
# No new upgrade operations detected.  (exit 0)

# Tables present: alembic_version, bids, buses, contracts, events, games, generators,
# lines, loads, market_results, players, power_flow_results, transactions, users
```

PostgreSQL 16 (Docker `postgres:16-alpine`, port 15432) also verified:
- `DATABASE_URL=postgres://market:market@127.0.0.1:15432/marketgame .venv/bin/alembic upgrade head` → exit 0.
- `alembic check` → `No new upgrade operations detected.` (exit 0).
- Upgrading a DB from revision `54b29d67da00` with an existing `users`/`games`/`players` row through the fixed `d8389e46e789` and new head succeeded; `players.created_at is not null` backfilled (`t`).
- Live app smoke against PostgreSQL succeeded: health, register, create, join 201, start `in_progress ai: 1`, bid submit 200, advance `processed_turn 1 completed results: 24`, leaderboard populated.

### 4. Local uvicorn + curl smoke (temp SQLite, port 8123)

Saved full transcript: `/private/var/folders/yh/8z3qlbw15b148k13hmjvwbs40000gn/T/pc-6b1251e4-uARbF7/opencode/forge_smoke_curl.log`. Key snippets:

```text
GET /health -> {"status":"healthy","service":"electricity-market-game","version":"0.2.0"}
POST /api/v1/auth/register -> HTTP 201 (token + user)
POST /api/v1/auth/login (form) -> HTTP 200
POST /api/v1/games/create {"max_turns":2} -> 201 {"status":"setup","current_turn":0,"last_processed_turn":null,...}
POST /api/v1/games/1/join -> 201 {"company_name":"Smoke Power","is_ai":false,...}
POST /api/v1/games/1/start -> {'ai_players_added': 1, 'status': 'in_progress', 'turn': 1, 'players': ['Smoke Power', 'AI Balanced']}
GET my-player -> [(1, 'Gas CCGT', 300.0, 45.0), (2, 'Wind Farm', 150.0, 0.0)]
POST /api/v1/market/bids/submit (hour 24) -> 200 active bid
POST /api/v1/games/1/advance_turn (turn 1) -> {'processed_turn': 1, 'turn': 2, 'status': 'in_progress', 'market_results_count': 24, ...}
GET market/results turn=1 -> {'hours': 24, 'first_hour': 1, 'last_hour': 24, 'hour24': {'hour':24,'clearing_price':48.51,...,'total_accepted_generation':470.46...}}
GET market/clearing_results hour=24 -> 200 exact contract fields
GET market/merit_order hour=24 -> mcp 48.51, 3 bids, clearing_quantity 470.46...
GET analytics/leaderboard -> ranked AI Balanced / Smoke Power with cash_balance/cumulative_profit/generation
POST advance_turn (turn 2) -> {'processed_turn': 2, 'turn': 2, 'status': 'completed', 'market_results_count': 24, 'game_status': 'completed', 'last_processed_turn': 2}
POST advance_turn after completion -> HTTP 400 {"detail":"Game is not in progress"}
GET / (no frontend) -> JSON root fallback
GET /api/v1/unknown -> HTTP 404 {"detail":"Not Found"}
SMOKE_OK
```

Server was killed after smoke (port 8123 free).

### 5. Docker

- `docker --version`: `Docker version 28.5.1, build e180ab8` (daemon available).
- `docker build -t marketgame-forge-test .` → exit 0 (built `pandapower` wheel inside `python:3.11-slim`, installed all requirements, non-root `appuser`).
- Container smoke (`docker run -p 18123:8000`, `DATABASE_URL=sqlite:////tmp/marketgame.db`, `SECRET_KEY` set):
  - `/health` → 200 healthy version 0.2.0
  - `/` → JSON fallback (no frontend copied in this branch)
  - register → create game → join 201 → start (`in_progress`, AI added) → advance (`processed_turn 1`, `completed`, `market_results 24`)
  - `docker exec ... alembic upgrade head` rerun → exit 0 (idempotent, no migrations applied)
  - container logs show uvicorn startup and all 200/201 responses.
- Container removed after test.

### 6. Lint / compile

- `.venv/bin/python -m compileall -q app main.py scripts/seed_db.py` → OK.
- `.venv/bin/flake8` on changed/new files (excluding pre-existing `network_service.py`/`power_flow_service.py`/`power_flow_result.py` style warnings) → clean.

## Files changed / added

**Added:** `app/services/game_service.py`, `migrations/versions/9f3c2e1a7b64_sync_schema_transactions_power_flow_turn_columns.py`, `Dockerfile`, `.dockerignore`, `railway.toml`, `scripts/entrypoint.sh`, `docs/backend-review-report.md`, `tests/routes/test_contract_flow.py`, `tests/services/test_hardening_services.py`, `tests/test_hosting_and_config.py`, `tests/test_migrations.py`.

**Modified:** `requirements.txt`, `.env.example`, `.gitignore`, `app/__init__.py`, `app/config/settings.py`, `app/db/database.py`, `app/utils/jwt_utils.py`, `app/models/{game,bid,player,load,market_result}.py`, `app/schemas.py`, `app/routes/{auth,games,market,portfolio,analytics}.py`, `app/services/{bid,turn,market_clearing,settlement,demand,ai,analytics}_service.py`, `main.py`, `migrations/env.py`, `migrations/versions/d8389e46e789_add_created_at_to_player_model.py`, `scripts/seed_db.py`, plus updated legacy tests (`tests/routes/test_games.py`, `tests/services/test_bid_service.py`, `tests/services/test_market_clearing_service.py`, `tests/services/test_turn_service.py`, `tests/test_main.py`). `coverage.xml` was regenerated by pytest; restored to baseline commit state to keep diff clean.

## Deferred / follow-ups (not MVP blockers)

1. Network/financial endpoints remain documented 200 stubs; power-flow results are persisted but not used by merit-order clearing (congestion/nodal pricing post-MVP, Plan 003/004).
2. Portfolio `build_plant`, `retire_plant`, `maintenance_schedule` remain placeholders; generator lifecycle/investment not in MVP contract.
3. `NetworkService.load_network_from_db` recreates the default pandapower network instead of deserializing `Game.network_config`; not used by MVP loop.
4. Financial instruments (`Contract`), intraday/FCR/aFRR markets, and advanced AI strategies beyond balanced/conservative/aggressive/greedy are outside MVP.
5. No refresh-token/revocation or rate limiting; JWT secret must be configured in production (ephemeral fallback prevents insecure default but invalidates sessions on restart). `ALLOWED_HOSTS` defaults to `*` for Railway convenience; set explicit allowed hosts in production.
6. Pre-existing flake8 style issues in `network_service.py`, `power_flow_service.py`, `power_flow_result.py` left untouched (functional tests pass).

**Commit:** see `forge/backend-hardening` HEAD (single backend hardening commit; not pushed per instructions).
