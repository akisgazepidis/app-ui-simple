"""No minimum order per harvest (decision 24/12)

The only minimum is the platform's, per collection centre. The column stays for older
rows and is no longer filled.

Revision ID: 0013
Revises: 0012
"""
from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("harvest_batches", "min_order_kg", existing_type=sa.Numeric(10, 2), nullable=True)


def downgrade() -> None:
    op.execute(sa.text(
        "UPDATE harvest_batches SET min_order_kg = total_quantity_kg WHERE min_order_kg IS NULL"
    ))
    op.alter_column("harvest_batches", "min_order_kg", existing_type=sa.Numeric(10, 2), nullable=False)
