"""Fresh-database Alembic migration verification."""

import os
import sqlite3
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]


def _run_alembic(db_path: Path, *args: str) -> subprocess.CompletedProcess:
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_path}"
    env["SECRET_KEY"] = "test-secret-key-for-alembic-verification-0123456789"
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=str(REPO_ROOT),
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )


def test_alembic_upgrade_head_on_fresh_sqlite_database(tmp_path):
    db_path = tmp_path / "fresh.db"
    upgrade = _run_alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr

    conn = sqlite3.connect(db_path)
    try:
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
        }
        assert {
            "users", "games", "players", "buses", "lines", "generators", "loads",
            "bids", "market_results", "contracts", "events", "transactions",
            "power_flow_results", "alembic_version",
        }.issubset(tables)

        game_columns = {row[1] for row in conn.execute("PRAGMA table_info(games)")}
        assert "last_processed_turn" in game_columns

        bid_columns = {row[1]: row for row in conn.execute("PRAGMA table_info(bids)")}
        assert "turn" in bid_columns
        # quantity_mw / price_eur_per_mwh are nullable for multi-block bids
        assert bid_columns["quantity_mw"][3] == 0
        assert bid_columns["price_eur_per_mwh"][3] == 0
    finally:
        conn.close()

    # Upgrade is idempotent (safe on redeploy)
    again = _run_alembic(db_path, "upgrade", "head")
    assert again.returncode == 0, again.stdout + again.stderr

    # SQLAlchemy models match migrated schema (no pending autogenerate ops)
    check = _run_alembic(db_path, "check")
    assert check.returncode == 0, check.stdout + check.stderr
