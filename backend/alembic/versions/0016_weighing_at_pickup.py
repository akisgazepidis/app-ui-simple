"""Weighing at pickup (plan 24/12, commit 5)

The courier confirms the weight or enters the weighed kilos. Up to the tolerance nothing
changes; below it the order drops to the weighed kilos and its totals are worked out again.

Revision ID: 0016
Revises: 0015
"""
from alembic import op
import sqlalchemy as sa

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shipments", sa.Column("pickup_weight_kg", sa.Numeric(10, 2), nullable=True))
    op.add_column("orders", sa.Column("ordered_quantity_kg", sa.Numeric(10, 2), nullable=True))
    op.bulk_insert(
        sa.table("app_settings", sa.column("key"), sa.column("value"), sa.column("note")),
        [{"key": "weight_tolerance_pct", "value": "2",
          "note": "Απόκλιση βάρους στην παραλαβή χωρίς αλλαγή στην παραγγελία (%)"}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM app_settings WHERE key = 'weight_tolerance_pct'")
    op.drop_column("orders", "ordered_quantity_kg")
    op.drop_column("shipments", "pickup_weight_kg")
