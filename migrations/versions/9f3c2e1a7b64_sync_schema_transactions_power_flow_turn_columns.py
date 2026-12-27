"""Sync schema: transactions, power_flow_results, game/bid turn tracking

Revision ID: 9f3c2e1a7b64
Revises: d8389e46e789
Create Date: 2026-12-27 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9f3c2e1a7b64'
down_revision: Union[str, Sequence[str], None] = 'd8389e46e789'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema to match current SQLAlchemy models."""
    # --- games: track last processed turn ---
    op.add_column('games', sa.Column('last_processed_turn', sa.Integer(), nullable=True))

    # --- bids: turn association + nullable single-block columns ---
    op.add_column('bids', sa.Column('turn', sa.Integer(), nullable=True))
    op.create_index(op.f('ix_bids_turn'), 'bids', ['turn'], unique=False)
    with op.batch_alter_table('bids') as batch_op:
        batch_op.alter_column('quantity_mw', existing_type=sa.Float(), nullable=True)
        batch_op.alter_column('price_eur_per_mwh', existing_type=sa.Float(), nullable=True)

    # --- transactions: financial audit trail ---
    op.create_table(
        'transactions',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('game_id', sa.Integer(), nullable=False),
        sa.Column('player_id', sa.Integer(), nullable=False),
        sa.Column('turn', sa.Integer(), nullable=False),
        sa.Column('hour', sa.Integer(), nullable=False),
        sa.Column('transaction_type', sa.String(length=50), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['game_id'], ['games.id'], ),
        sa.ForeignKeyConstraint(['player_id'], ['players.id'], ),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_transactions_game_id'), 'transactions', ['game_id'], unique=False)
    op.create_index(op.f('ix_transactions_id'), 'transactions', ['id'], unique=False)
    op.create_index(op.f('ix_transactions_player_id'), 'transactions', ['player_id'], unique=False)

    # --- power_flow_results: AC/DC power flow analysis results ---
    op.create_table(
        'power_flow_results',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('game_id', sa.Integer(), nullable=False),
        sa.Column('turn', sa.Integer(), nullable=False),
        sa.Column('hour', sa.Integer(), nullable=False),
        sa.Column('bus_voltages', sa.Text(), nullable=False),
        sa.Column('line_flows', sa.Text(), nullable=False),
        sa.Column('line_loadings', sa.Text(), nullable=True),
        sa.Column('total_loss_mw', sa.Float(), nullable=False),
        sa.Column('loss_allocation', sa.Text(), nullable=True),
        sa.Column('converged', sa.String(length=20), nullable=False),
        sa.Column('iteration_count', sa.Integer(), nullable=True),
        sa.Column('max_voltage_violation', sa.Float(), nullable=True),
        sa.Column('solver_type', sa.String(length=50), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['game_id'], ['games.id'], ),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_power_flow_results_game_id'), 'power_flow_results', ['game_id'], unique=False)
    op.create_index(op.f('ix_power_flow_results_hour'), 'power_flow_results', ['hour'], unique=False)
    op.create_index(op.f('ix_power_flow_results_id'), 'power_flow_results', ['id'], unique=False)
    op.create_index(op.f('ix_power_flow_results_turn'), 'power_flow_results', ['turn'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_power_flow_results_turn'), table_name='power_flow_results')
    op.drop_index(op.f('ix_power_flow_results_id'), table_name='power_flow_results')
    op.drop_index(op.f('ix_power_flow_results_hour'), table_name='power_flow_results')
    op.drop_index(op.f('ix_power_flow_results_game_id'), table_name='power_flow_results')
    op.drop_table('power_flow_results')

    op.drop_index(op.f('ix_transactions_player_id'), table_name='transactions')
    op.drop_index(op.f('ix_transactions_id'), table_name='transactions')
    op.drop_index(op.f('ix_transactions_game_id'), table_name='transactions')
    op.drop_table('transactions')

    with op.batch_alter_table('bids') as batch_op:
        batch_op.alter_column('quantity_mw', existing_type=sa.Float(), nullable=False)
        batch_op.alter_column('price_eur_per_mwh', existing_type=sa.Float(), nullable=False)
    op.drop_index(op.f('ix_bids_turn'), table_name='bids')
    op.drop_column('bids', 'turn')
    op.drop_column('games', 'last_processed_turn')
