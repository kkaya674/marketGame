# Development Guide

Comprehensive guide for developing and extending the Electricity Market Simulation Game.

## Table of Contents

1. [Environment Setup](#environment-setup)
2. [Project Architecture](#project-architecture)
3. [Development Workflow](#development-workflow)
4. [Testing](#testing)
5. [Code Quality](#code-quality)
6. [Adding Features](#adding-features)
7. [Debugging](#debugging)

## Environment Setup

### Prerequisites

- Python 3.10+ (tested with 3.14)
- Git
- pip or conda

### Initial Setup

```bash
# 1. Clone repository
git clone https://github.com/example/electricity-market-game.git
cd electricity-market-game

# 2. Create virtual environment
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements-dev.txt

# 4. Setup environment
cp .env.example .env
# Edit .env as needed

# 5. Initialize database
python -m alembic upgrade head
python scripts/seed_db.py

# 6. Verify setup
pytest
```

### Running the Server

```bash
# Development mode with auto-reload
uvicorn main:app --reload

# Production mode
uvicorn main:app --host 0.0.0.0 --port 8000

# With custom settings
uvicorn main:app --host 127.0.0.1 --port 8000 --workers 4
```

Access the API at `http://localhost:8000` and docs at `/docs`.

## Project Architecture

### Folder Structure

**`app/`** - Main application code
- `config/` - Configuration (settings.py)
- `db/` - Database layer (database.py, Base)
- `middleware/` - Request middleware (auth.py)
- `models/` - SQLAlchemy ORM models (11 models)
- `routes/` - API endpoints (7 route modules)
- `schemas.py` - Pydantic validation schemas
- `utils/` - Utility functions (security, JWT)

**`tests/`** - Test suite
- `conftest.py` - Pytest fixtures and configuration
- `models/` - Model unit tests
- `routes/` - API endpoint tests
- `utils/` - Utility function tests

**`migrations/`** - Alembic database migrations

**`scripts/`** - Utility scripts (seed_db.py)

### Design Patterns

**Separation of Concerns:**
- Models: Database schema and relationships
- Routes: HTTP endpoints and request handling
- Middleware: Cross-cutting concerns (auth, logging)
- Utils: Reusable business logic

**Dependency Injection:**
- FastAPI `Depends()` for database sessions
- Authentication via `get_current_user` dependency
- Role-based access control via `require_role` decorator

**Test-Driven Development (TDD):**
- Tests written before implementation
- Test fixtures in conftest.py
- All 34 tests passing (100% pass rate)

### Key Technologies

- **FastAPI 0.119.1** - Modern async web framework
- **SQLAlchemy 2.0.36** - ORM for database operations
- **Pydantic 2.12.5** - Data validation
- **Alembic 1.14.0** - Database migrations
- **pytest 9.0.2** - Testing framework
- **python-jose 3.3.0** - JWT token handling
- **passlib 1.7.4** - Password hashing

## Development Workflow

### Git Workflow

```bash
# Create feature branch
git checkout -b feature/new-feature

# Make changes and commit
git add .
git commit -m "Add new feature"

# Keep branch updated
git fetch origin
git rebase origin/main

# Push and create PR
git push origin feature/new-feature
```

### Code Style

Code is automatically enforced via pre-commit checks:

```bash
# Format code
black app/ tests/

# Check style
flake8 app/ tests/

# Type checking
mypy app/
```

### Commit Messages

Follow conventional commits:
```
feat: Add game creation endpoint
fix: Correct JWT token expiration
docs: Update API documentation
test: Add tests for game lifecycle
refactor: Simplify authentication middleware
```

## Testing

### Test Structure

Tests mirror the app structure:
- `tests/models/` → `app/models/`
- `tests/routes/` → `app/routes/`
- `tests/utils/` → `app/utils/`

### Running Tests

```bash
# Run all tests
pytest

# Run specific file
pytest tests/routes/test_games.py

# Run specific class
pytest tests/routes/test_games.py::TestGameCreate

# Run specific test
pytest tests/routes/test_games.py::TestGameCreate::test_create_game_success

# With detailed output
pytest -vv

# With coverage
pytest --cov=app --cov-report=html

# Watch mode (requires pytest-watch)
ptw
```

### Test Fixtures (conftest.py)

```python
# Database fixtures
test_db              # Fresh in-memory database per test
test_client          # FastAPI TestClient with DB override

# User fixtures
test_admin_user      # Admin user for testing
test_gm_user         # Game master user
test_player_user     # Regular player user

# Auth fixtures
auth_headers_admin   # JWT token header for admin
auth_headers_gm      # JWT token header for GM
auth_headers_player  # JWT token header for player

# Game fixtures
game_id              # Created test game with admin user
```

### Writing Tests (TDD)

1. **Write test first (RED)**
   ```python
   def test_new_feature(self, test_client, auth_headers):
       response = test_client.post(
           "/api/v1/endpoint",
           json={"data": "value"},
           headers=auth_headers
       )
       assert response.status_code == 200
       assert response.json()["expected"] == "value"
   ```

2. **Implement feature (GREEN)**
   ```python
   @router.post("/endpoint")
   def feature(data: InputSchema, current_user: User = Depends(get_current_user)):
       # Implementation
       return {"expected": "value"}
   ```

3. **Refactor (REFACTOR)**
   - Improve code quality
   - Keep tests passing
   - No new features

## Code Quality

### Running Quality Checks

```bash
# All checks
black app/ tests/
flake8 app/ tests/
mypy app/
pytest --cov=app --cov-fail-under=80

# Or run all at once with a script
./scripts/quality-check.sh  # (create this if needed)
```

### Coverage Requirements

- **Target:** ≥80% code coverage
- **Critical paths:** 100% (auth, game lifecycle)
- **Optional paths:** ≥70% (stubs, future features)

### Code Style Guidelines

**Black:**
- Line length: 100 characters
- Single quotes: allowed
- Trailing commas: automatic

**Flake8:**
- Max line length: 100
- Ignore: E203 (whitespace around colons), W503, E501
- Per-file ignores: F401 (unused imports in __init__)

**Type Hints:**
- Use for function parameters and returns
- Use `Optional[T]` for nullable types
- Use `List[T]`, `Dict[K, V]` for collections

## Adding Features

### Adding a New Endpoint

1. **Create test file** (tests/routes/test_feature.py)
   ```python
   import pytest
   from fastapi import status
   
   def test_new_endpoint(test_client, auth_headers):
       response = test_client.post(
           "/api/v1/feature",
           json={"param": "value"},
           headers=auth_headers
       )
       assert response.status_code == status.HTTP_201_CREATED
   ```

2. **Run test (should fail)**
   ```bash
   pytest tests/routes/test_feature.py::test_new_endpoint -v
   ```

3. **Create route** (app/routes/feature.py)
   ```python
   from fastapi import APIRouter
   from app.middleware.auth import get_current_user
   
   router = APIRouter(prefix="/api/v1/feature", tags=["Feature"])
   
   @router.post("/create")
   def create_feature(current_user: User = Depends(get_current_user)):
       # Implementation
       return {"status": "created"}
   ```

4. **Register route** (main.py)
   ```python
   from app.routes import feature
   app.include_router(feature.router)
   ```

5. **Create schema** (app/schemas.py)
   ```python
   class FeatureCreate(BaseModel):
       param: str
   
   class FeatureResponse(BaseModel):
       id: int
       param: str
   ```

6. **Run test (should pass)**
   ```bash
   pytest tests/routes/test_feature.py -v
   ```

### Adding a Database Model

1. **Create model** (app/models/feature.py)
   ```python
   from sqlalchemy import Column, Integer, String, ForeignKey
   from sqlalchemy.orm import relationship
   from app.db.database import Base
   
   class Feature(Base):
       __tablename__ = "features"
       id = Column(Integer, primary_key=True)
       name = Column(String, nullable=False)
   ```

2. **Import in init** (app/models/__init__.py)
   ```python
   from .feature import Feature
   __all__ = [..., "Feature"]
   ```

3. **Create migration**
   ```bash
   alembic revision --autogenerate -m "add feature table"
   alembic upgrade head
   ```

4. **Write tests** (tests/models/test_feature.py)
   ```python
   def test_create_feature(test_db):
       feature = Feature(name="test")
       test_db.add(feature)
       test_db.commit()
       assert feature.id is not None
   ```

## Debugging

### Using Print Debugging

```python
# Simple print
print(f"Value: {variable}")

# Pretty print
import json
print(json.dumps(data, indent=2))

# Using logger
import logging
logger = logging.getLogger(__name__)
logger.debug(f"Debug message: {variable}")
```

### Using Python Debugger

```python
# Add breakpoint
import pdb; pdb.set_trace()

# Or (Python 3.7+)
breakpoint()

# Commands in pdb:
# n - next line
# s - step into
# c - continue
# l - list code
# p variable - print variable
# pp variable - pretty print
```

### Running with Debugger

```bash
# Run with debugger
python -m pdb -m pytest tests/routes/test_games.py::TestGameCreate::test_create_game_success

# Or use IDE debugger (VS Code, PyCharm)
```

### Logging Configuration

```python
import logging

logger = logging.getLogger(__name__)

# In your function
logger.info("Game created successfully")
logger.warning("Performance issue detected")
logger.error("Failed to process bid")
```

### Database Inspection

```bash
# Open SQLite shell
sqlite3 marketgame.db

# Common commands
.tables                          # List all tables
SELECT * FROM users;             # View users
SELECT * FROM games;             # View games
PRAGMA table_info(games);        # View table schema
.quit                            # Exit
```

### Performance Profiling

```python
import cProfile
import pstats

# Profile a function
cProfile.run('function_name()')

# More detailed profiling
profiler = cProfile.Profile()
profiler.enable()
# ... code to profile ...
profiler.disable()
stats = pstats.Stats(profiler)
stats.sort_stats('cumulative')
stats.print_stats(10)  # Top 10 functions
```

## Troubleshooting

### Common Issues

**"ModuleNotFoundError: No module named 'app'"**
- Solution: Ensure you're in project root and virtual environment is activated

**"Database locked" errors**
- Solution: Close other connections, or use `check_same_thread=False` in SQLite

**"JWT token invalid"**
- Solution: Verify token hasn't expired, check SECRET_KEY in .env

**"Test fixtures not found"**
- Solution: Ensure conftest.py is in tests/ directory

**"Port already in use"**
- Solution: Kill process on port 8000 or use different port

## Resources

- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [SQLAlchemy Documentation](https://docs.sqlalchemy.org/)
- [Pytest Documentation](https://docs.pytest.org/)
- [Pydantic Documentation](https://docs.pydantic.dev/)
- [Alembic Documentation](https://alembic.sqlalchemy.org/)

## Contributing

Please follow the development workflow above and ensure:
1. All tests pass
2. Code coverage ≥80%
3. Code style checks pass
4. Type hints are present
5. Documentation is updated

---

**Last Updated:** February 24, 2026  
**Version:** 0.1.0
