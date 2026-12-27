"""add created_at to Player model

Revision ID: d8389e46e789
Revises: 54b29d67da00
Create Date: 2026-02-24 14:54:12.409393

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8389e46e789'
down_revision: Union[str, Sequence[str], None] = '54b29d67da00'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema.

    Adds players.created_at as nullable, backfills existing rows, then enforces
    NOT NULL. This keeps the upgrade safe on non-empty tables in both SQLite and
    PostgreSQL (a direct ADD COLUMN NOT NULL fails when rows already exist).
    """
    op.add_column('players', sa.Column('created_at', sa.DateTime(), nullable=True))
    op.execute("UPDATE players SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL")
    with op.batch_alter_table('players') as batch_op:
        batch_op.alter_column('created_at', existing_type=sa.DateTime(), nullable=False)
    op.create_index(op.f('ix_players_created_at'), 'players', ['created_at'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_players_created_at'), table_name='players')
    op.drop_column('players', 'created_at')
