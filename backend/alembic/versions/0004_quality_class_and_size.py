"""quality class and size on harvest batches (phase 1, commit 5)

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("harvest_batches", sa.Column("quality_class", sa.String(20)))
    op.add_column("harvest_batches", sa.Column("size_label", sa.String(50)))


def downgrade() -> None:
    op.drop_column("harvest_batches", "size_label")
    op.drop_column("harvest_batches", "quality_class")
