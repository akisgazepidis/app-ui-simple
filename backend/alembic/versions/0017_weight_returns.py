"""Weighing at pickup: 1% tolerance, extra kilos go back to the seller

The tolerance drops from 2% to 1%. Kilos weighed above the order (beyond the tolerance) are
taken out by the courier and handed back to the seller; the shipment records how many.

Revision ID: 0017
Revises: 0016
"""
from alembic import op
import sqlalchemy as sa

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shipments", sa.Column("returned_kg", sa.Numeric(10, 2), nullable=True))
    op.execute("UPDATE app_settings SET value = '1' WHERE key = 'weight_tolerance_pct'")


def downgrade() -> None:
    op.execute("UPDATE app_settings SET value = '2' WHERE key = 'weight_tolerance_pct'")
    op.drop_column("shipments", "returned_kg")
