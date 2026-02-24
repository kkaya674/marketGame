# Changelog

All notable changes to the Electricity Market Simulation Game project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

---

## [Unreleased]

### Planned

- Market clearing algorithm
- Network power flow solver
- Advanced financial instruments
- AI-based optimization
- Performance analytics dashboards

