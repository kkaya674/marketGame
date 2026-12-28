# Changelog

All notable changes to the Electricity Market Simulation Game project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

#### Daily bulk bid entry — "Günlük Tablo" / "Daily Table" (TES-80)
- **Bulk bid endpoint** — `POST /api/v1/market/bids/bulk` accepts up to 24 delivery-hour rows
  (including multi-block rows, 1–10 blocks each) plus explicit `cancel_hours`, validates every
  row with the existing single-bid rules first, and saves/cancels in one atomic transaction
  (rollback on any failure). Stable 400 error messages, same auth/ownership/turn isolation as
  single bid submission; no database schema change or migration.
- **Daily Table UI** — a `Günlük Tablo / Daily Table` tab beside the existing single-hour bid
  form: 24-row order-blotter table (Hour | Quantity MW | Price €/MWh | clear row) with sticky
  header, hour column and summary/save bar. Active single-block bids are prefilled; multi-block
  rows are flagged `Çok bloklu / Multi-block` and left untouched unless explicitly replaced.
  Row states: Active, Changed, New, Multi-block, Cancel, Error; unsaved drafts survive polling,
  language switches and silent game reloads, and row state reconciles from server data.
- **Spreadsheet workflows** — Excel/Google Sheets paste (2-column qty+price, 3-column
  hour-first, 1-column; TSV, semicolon, unambiguous comma; blanks clear cells; 4+ columns and
  unknown hours warn), arrow/Enter/Shift+Enter/Tab grid navigation without implicit submit,
  `Ctrl/Cmd+D` or **Fill down**, **Clear row** (empty single-block baseline flows into
  `cancel_hours`), **Clear all** with confirmation, `Ctrl/Cmd+Enter` save, live per-cell
  validation (required pairs, min/max, capacity hard error, availability soft warning) and
  localized server error banner that preserves inputs.
- **Bilingual TR/EN** — all new labels, tooltips, toasts, validation and backend bulk error
  translations in `frontend/static/i18n.js`; responsive 390 px layout with no horizontal page
  overflow and 44 px touch controls on mobile.
- **Tests** — `tests/routes/test_bulk_bids.py` + service transaction tests (bulk contract
  scenarios 1–14, rollback, isolation, OpenAPI/422), plus frontend i18n assertions and
  dependency-free checks (`check-i18n.mjs`, `test-i18n.mjs`).

### Planned

- Market clearing algorithm
- Network power flow solver
- Advanced financial instruments
- AI-based optimization
- Performance analytics dashboards

## [0.2.0] - 2026-02-24

### Added

#### Basic Market Engine MVP (Milestones 2-6)

##### Market Clearing & Financial Settlement (M2-M3)
- **BidService** (73 lines): Multi-block bidding system with validation
  - Support for multi-block bids with hourly granularity
  - Validation rules: capacity limits, price ranges (€0-500), minimum block size (1 MW), max 10 blocks per bid
  - Bid lifecycle management: submit, cancel, modify
  
- **DemandService** (19 lines): Stochastic demand generation
  - Normal distribution N(0,0.10) with ±20% bounds
  - Hour-by-hour demand variation from forecast
  
- **MarketClearingService** (53 lines): Merit order market clearing
  - Greedy dispatch algorithm sorted by bid price ascending
  - Clearing price determination from marginal bid
  - Multi-hour market clearing orchestration
  
- **SettlementService** (50 lines): Financial position calculation
  - Revenue calculation (qty × MCP)
  - Variable cost calculation (qty × marginal_cost)
  - Fixed cost allocation (€100/unit/turn)
  - Startup cost accounting
  - Bankruptcy detection and player elimination
  - Complete transaction audit trail

##### Turn Advancement & Maintenance (M4)
- **TurnService** (94 lines): Game state machine orchestration
  - Turn advancement workflow: demand → clearing → settlement → maintenance
  - Stochastic maintenance events with realistic probability:
    - Coal/Gas: 7.5%, duration 2-1 turns
    - Nuclear: 5.5%, duration 3 turns
    - Wind: 3.5%, duration 1 turn
  - Fixed cost calculation and event recording
  - Error handling for edge cases (e.g., no bids in hour)

##### Market Analytics & Visualization (M5)
- **AnalyticsService** (273 lines): Comprehensive market data aggregation
  - `get_market_clearing_results()`: MCP, demand, generation by hour
  - `get_merit_order_curve()`: Sorted bid stack with cumulative quantities
  - `get_price_history()`: Time-series of clearing prices (configurable look-back)
  - `get_player_performance()`: Cash balance, revenue, costs, profit, market share, acceptance rate per player
  - `get_leaderboard()`: Rank players by cash balance, profit, or market share
  - `get_system_statistics()`: System-wide energy traded, avg MCP, demand fulfillment %, turns cleared
  
- **API Endpoints** (12 total implemented):
  - Market routes: `/api/v1/market/bids` (submit/list/cancel/modify), `/api/v1/market/clearing_results`, `/api/v1/market/merit_order`
  - Analytics routes: `/api/v1/analytics/system_stats`, `/api/v1/analytics/player_performance`, `/api/v1/analytics/price_history`, `/api/v1/analytics/leaderboard`

##### AI Opponents & Bidding Strategies (M6)
- **AIService** (200+ lines): Autonomous player creation and strategy implementation
  - Four bidding strategies with economic rationale:
    - **Conservative**: Bid at marginal_cost × 1.20 with full capacity (100%)
    - **Aggressive**: Bid at marginal_cost × 1.05 with 80% capacity
    - **Balanced**: Bid at forecast_price ± 10% (adaptive) with 90% capacity
    - **Greedy**: Bid just below forecast price (3% discount) with 75% capacity
  - Price randomization (±5% noise) for realistic market behavior
  - Price bounds enforcement (no bidding below break-even)
  - Demand forecast knowledge (aggregate forecast, not perfect hour-by-hour)
  - 24-hour bid submission orchestration per turn

### Infrastructure

- **Test Coverage**: 40 passing tests across 6 service modules
  - M1 (Bid Submission): 7 tests
  - M2 (Market Clearing): 7 tests
  - M3 (Financial Settlement): 4 tests
  - M4 (Turn Advancement): 7 tests
  - M5 (Analytics): 7 tests
  - M6 (AI Opponents): 8 tests
  - Total: 100% pass rate (40/40)
  
- **Test-Driven Development**: All new features implemented following TDD (Red-Green-Refactor)
- **API Framework**: Full FastAPI integration with typed responses
- **Database**: SQLAlchemy ORM with 13 domain models
- **Math Libraries**: NumPy for stochastic calculations

### Fixed

- Load model field validation (removed invalid parameters)
- Event creation with severity field enforcement
- Market clearing with empty bid sets (graceful fallback)
- Merit order curve JSON parsing and cumulative calculation
- Player constraint enforcement (unique game_id + user_id combination)
- Bid capacity validation with stochastic quantity generation

### Documentation

- Comprehensive docstrings for all service methods
- Test fixtures with realistic game scenarios
- API endpoint type hints and validation

## [0.1.0] - 2026-02-24

### Added

#### Core Project Foundation (Milestone 1)
- Project structure and folder hierarchy
- Dependency management with pip (requirements.txt, requirements-dev.txt)
- Configuration management (config/settings.py)
- Development environment setup

#### Database Architecture (Milestone 2)
- SQLAlchemy ORM models (11 total):
  - User model with role-based access control (7 roles)
  - Game model with lifecycle states
  - Player model with portfolio tracking
  - Generator, Bus, Line, Load network models
  - Bid, MarketResult models for market operations
  - Contract, Event models for operations
- Alembic database migrations
- Database initialization with seed data

#### Authentication System (Milestone 3)
- JWT token-based authentication
- Password hashing with bcrypt (passlib)
- Role-based access control (RBAC) with 7 roles:
  - admin: System administrator
  - gm: Game master
  - genco: Generation company operator
  - retailer: Retailer operator
  - trader: Financial trader
  - tso: Transmission system operator
  - observer: Read-only observer
- HTTPBearer security scheme
- Token expiration and refresh logic

#### API Framework (Milestone 4)
- FastAPI web framework
- 7 route modules with 30+ endpoints:
  - **Authentication** (5 endpoints): Register, login, logout, refresh token, get current user
  - **Games** (5 endpoints): Create, get, join, start, advance turn
  - **Market** (5 stub endpoints): Submit bid, get bids, cancel bid, clearing results, merit order
  - **Portfolio** (4 stub endpoints): Get generators, build plant, retire plant, maintenance
  - **Network** (3 stub endpoints): Topology, power flow, congestion status
  - **Financial** (4 stub endpoints): Balance sheet, cash flow, P&L, contracts
  - **Analytics** (4 stub endpoints): Statistics, performance, price history, leaderboard
- Game lifecycle management (create → join → start → advance turn)
- Player portfolio initialization with €1M starting capital
- Request validation with Pydantic schemas
- Error handling with HTTPException

#### Development Tooling (Milestone 5)
- **pytest.ini**: Testing configuration with 80% coverage threshold
- **.flake8**: Code style linting configuration
- **mypy.ini**: Static type checking configuration
- **pyproject.toml**: Unified tool configuration
  - Black code formatter
  - isort import sorting
  - Mypy type checking
  - Pytest testing framework
- **README.md**: Comprehensive project documentation
- **DEVELOPMENT.md**: Detailed development guide

#### Automated Testing
- 34 comprehensive tests (100% pass rate)
- Test fixtures for authentication, users, games
- Model tests (user creation, password validation)
- Route tests for authentication and game endpoints
- 91.77% code coverage (exceeds 80% requirement)
- HTML coverage reports

#### Code Quality
- Black code formatter for consistent styling
- Flake8 linting with proper exclusions
- Mypy static type checking (0 errors)
- Type hints throughout codebase
- Comprehensive docstrings

### Technical Details

**Technology Stack**
- FastAPI 0.119.1 - Modern async web framework
- SQLAlchemy 2.0.36 - Object-relational mapping
- Pydantic 2.12.5 - Data validation and serialization
- Alembic 1.14.0 - Database schema migrations
- pytest 9.0.2 - Testing framework
- python-jose 3.3.0 - JWT token handling
- passlib 1.7.4 - Password hashing

**Database**
- SQLite for development
- 11 ORM models with relationships
- 2 migrations applied (initial schema + player created_at)

**API Documentation**
- OpenAPI/Swagger auto-generated at `/docs`
- ReDoc documentation at `/redoc`
- 30+ data schemas defined

### Known Issues

- Minor deprecation warnings from SQLAlchemy (utcnow() → now(UTC))
- HTTP 422 status code name changed (still functionally equivalent)
- Third-party libraries (passlib, python-jose) without full type stubs

### Testing Results

- **Unit Tests**: 34/34 passing ✅
- **Code Coverage**: 91.77% (target: 80%) ✅
- **Type Checking**: 0 errors ✅
- **Code Style**: 0 flake8 violations ✅
- **Integration**: All endpoints responding correctly ✅

### Files Created

**Configuration**
- pytest.ini (test framework)
- .flake8 (linting)
- mypy.ini (type checking)
- pyproject.toml (unified configuration)
- VERSION (version file)
- CHANGELOG.md (this file)

**Documentation**
- README.md (comprehensive guide)
- DEVELOPMENT.md (development guide)

**Code Files** (28 files total)
- 7 route modules
- 11 database models
- 5 utility modules
- 11 Pydantic schemas
- Configuration files
- Test suite (34 tests)

### Next Steps

The foundation (v0.1.0) is complete with full authentication, basic game management, and comprehensive testing infrastructure. Future milestones will implement:

- **Plan 002**: Basic market engine and day-ahead market functionality
- **Plan 003**: Network integration and power flow analysis
- **Plan 004**: Advanced markets and financial instruments
- **Plan 005**: Optimization tools and AI integration

### Contributors

- Development Team

