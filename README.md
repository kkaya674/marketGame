# Electricity Market Simulation Game

A realistic electricity market trading simulation platform built with FastAPI and SQLAlchemy.

## Overview

This project implements a comprehensive electricity market simulation game where players can:
- Create and manage power generation facilities
- Submit bids to electricity markets
- Manage financial portfolios and contracts
- Analyze network topology and power flows
- Compete in a multi-turn game environment

## Quick Start

### Prerequisites

- Python 3.10 or higher
- pip or conda package manager

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/example/electricity-market-game.git
   cd electricity-market-game
   ```

2. **Create a virtual environment**
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   ```

3. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

4. **Set up environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

5. **Initialize the database**
   ```bash
   python -m alembic upgrade head
   python scripts/seed_db.py
   ```

6. **Start the server**
   ```bash
   uvicorn main:app --reload
   ```

The API will be available at `http://localhost:8000` with interactive documentation at `/docs`.

## Project Structure

```
electricity-market-game/
├── app/
│   ├── __init__.py
│   ├── config/
│   │   └── settings.py          # Configuration management
│   ├── db/
│   │   └── database.py          # Database connection and setup
│   ├── middleware/
│   │   └── auth.py              # Authentication and RBAC
│   ├── models/
│   │   ├── __init__.py
│   │   ├── user.py
│   │   ├── game.py
│   │   ├── player.py
│   │   ├── bus.py
│   │   ├── line.py
│   │   ├── generator.py
│   │   ├── load.py
│   │   ├── bid.py
│   │   ├── market_result.py
│   │   ├── contract.py
│   │   └── event.py
│   ├── routes/
│   │   ├── __init__.py
│   │   ├── auth.py              # Authentication endpoints
│   │   ├── games.py             # Game management endpoints
│   │   ├── market.py            # Market operations (stubs)
│   │   ├── portfolio.py         # Portfolio management (stubs)
│   │   ├── network.py           # Network topology (stubs)
│   │   ├── financial.py         # Financial reporting (stubs)
│   │   └── analytics.py         # Analytics (stubs)
│   ├── schemas.py               # Pydantic validation schemas
│   └── utils/
│       ├── security.py          # Password hashing
│       └── jwt_utils.py         # JWT token handling
├── migrations/                  # Alembic database migrations
│   ├── env.py
│   └── versions/
├── scripts/
│   └── seed_db.py              # Database seeding script
├── tests/
│   ├── conftest.py             # Pytest fixtures
│   ├── test_main.py            # Main endpoint tests
│   ├── models/
│   │   └── test_user.py        # User model tests
│   ├── routes/
│   │   ├── test_auth.py        # Auth endpoint tests
│   │   └── test_games.py       # Game endpoint tests
│   └── utils/
│       └── test_jwt.py         # JWT utility tests
├── main.py                      # FastAPI application entry point
├── .env.example                 # Environment variables template
├── .gitignore
├── .flake8                      # Flake8 linter configuration
├── mypy.ini                     # Mypy type checker configuration
├── pytest.ini                   # Pytest configuration
├── pyproject.toml              # Python project and tool configuration
├── requirements.txt            # Core dependencies
├── requirements-dev.txt        # Development dependencies
└── README.md                   # This file
```

## API Endpoints

### Authentication (`/api/v1/auth`)
- `POST /register` - User registration
- `POST /login` - User login (returns JWT token)
- `GET /me` - Get current user profile

### Games (`/api/v1/games`)
- `POST /create` - Create new game (admin/gm)
- `GET /{game_id}` - Get game details
- `POST /{game_id}/join` - Join game as player
- `POST /{game_id}/start` - Start game (gm only)
- `POST /{game_id}/advance_turn` - Advance to next turn (gm only)

### Market (`/api/v1/market`) - *Stubs (Plan 002)*
- `POST /bids` - Submit bid
- `GET /bids` - Get user's bids
- `DELETE /bids/{bid_id}` - Cancel bid
- `GET /clearing_results` - Get market clearing results
- `GET /merit_order` - Get bid merit order

### Portfolio (`/api/v1/portfolio`) - *Stubs (Plan 003)*
- `GET /generators` - Get user's generators
- `POST /build_plant` - Build new power plant
- `POST /retire_plant/{id}` - Retire power plant
- `GET /maintenance_schedule` - Get maintenance schedule

### Network (`/api/v1/network`) - *Stubs (Plan 003)*
- `GET /topology` - Get network topology
- `GET /power_flow_results` - Get power flow results
- `GET /congestion_status` - Get congestion status

### Financial (`/api/v1/financial`) - *Stubs (Plan 004)*
- `GET /balance_sheet` - Get balance sheet
- `GET /cash_flow` - Get cash flow statement
- `GET /p_and_l` - Get profit & loss statement
- `GET /contracts` - Get active contracts

### Analytics (`/api/v1/analytics`) - *Stubs (Plan 005)*
- `GET /game_statistics` - Get game statistics
- `GET /player_performance` - Get player performance
- `GET /price_history` - Get price history
- `GET /leaderboard` - Get leaderboard

## Testing

### Run all tests
```bash
pytest
```

### Run specific test file
```bash
pytest tests/routes/test_games.py -v
```

### Run with coverage report
```bash
pytest --cov=app --cov-report=html
# Coverage report will be in htmlcov/index.html
```

### Run specific test class
```bash
pytest tests/routes/test_games.py::TestGameCreate -v
```

## Code Quality

### Format code with Black
```bash
black app/ tests/
```

### Check code style with Flake8
```bash
flake8 app/ tests/
```

### Type checking with Mypy
```bash
mypy app/
```

### Run all checks
```bash
black app/ tests/
flake8 app/ tests/
mypy app/
pytest
```

## Database

### Database Schema
The project uses SQLAlchemy ORM with SQLite (development) and supports PostgreSQL (production).

**Core Models:**
- `User` - Players and administrators
- `Game` - Simulation session/tournament
- `Player` - Links users to games with portfolio
- `Bus` - Network nodes (substations)
- `Line` - Transmission connections between buses
- `Generator` - Power generation assets
- `Load` - Electricity demand at buses
- `Bid` - Market offers from players
- `MarketResult` - Market clearing outcomes
- `Contract` - Financial instruments (FTR, PPA)
- `Event` - Stochastic events affecting the game

### Migrations

View migration history:
```bash
alembic history
```

Create new migration (auto-detect changes):
```bash
alembic revision --autogenerate -m "describe change"
```

Apply migrations:
```bash
alembic upgrade head
```

Rollback last migration:
```bash
alembic downgrade -1
```

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for detailed development guide including:
- Setting up development environment
- Architecture and design patterns
- Adding new features
- Testing guidelines
- Debugging tips

## Authentication

The API uses JWT (JSON Web Token) bearer authentication. 

**Getting a token:**
```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "username=admin_user&password=password123"
```

**Using the token:**
```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
  http://localhost:8000/api/v1/auth/me
```

## User Roles and Permissions

- **admin**: Full system access, can create games
- **gm** (Game Master): Can create and manage games
- **genco**: Can build generators and submit bids
- **retailer**: Can purchase energy and manage portfolios
- **trader**: Can submit financial bids and contracts
- **tso** (Transmission System Operator): Can view network state
- **observer**: Read-only access to all data

## Configuration

Configuration is managed via environment variables in `.env`:

```env
DATABASE_URL=sqlite:///./marketgame.db
SECRET_KEY=your-secret-key-here
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440
CORS_ORIGINS=["http://localhost:3000"]
DEBUG=True
```

## Roadmap

- **Plan 001** - Project Foundation & Core Infrastructure (✅ Complete)
- **Plan 002** - Basic Market Engine (in progress)
- **Plan 003** - Network Integration & Power Flow
- **Plan 004** - Advanced Markets & Financial Instruments
- **Plan 005** - Optimization Tools & Advanced AI

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see LICENSE file for details.

## Version

**Current Release:** [v0.1.0](https://github.com/example/electricity-market-game/releases/tag/v0.1.0)

## Support

For questions or issues, please:
1. Check existing [issues](https://github.com/example/electricity-market-game/issues)
2. Create a new issue with detailed information
3. Contact the development team

---

**Last Updated:** February 24, 2026  
**Version:** 0.1.0  
**Status:** Alpha (Foundation Released)
