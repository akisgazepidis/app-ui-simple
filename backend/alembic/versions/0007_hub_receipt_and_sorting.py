"""weighing and sorting at the collection centre (phase 1, commit 10)

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("harvest_batches", sa.Column("received_kg", sa.Numeric(10, 2)))
    op.add_column("harvest_batches", sa.Column("received_at", sa.DateTime(timezone=True)))
    op.add_column("harvest_batches", sa.Column("sorted_kg", sa.Numeric(10, 2)))
    op.add_column("harvest_batches", sa.Column("sorting_closed_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    for col in ("sorting_closed_at", "sorted_kg", "received_at", "received_kg"):
        op.drop_column("harvest_batches", col)
