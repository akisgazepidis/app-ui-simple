"""A harvest with several categories (phase 1 plan 24/12, commit 3)

The harvest holds what its categories share (farm, product, date); each category
(size and class, kilos, price per kg) is a harvest_batches row linked to it.
Older batches keep harvest_id empty: a harvest of one category.

Revision ID: 0012
Revises: 0011
"""
from alembic import op
import sqlalchemy as sa

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "harvests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("farm_id", sa.Integer(), sa.ForeignKey("farms.id"), nullable=False),
        sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id"), nullable=True),
        sa.Column("product_name", sa.String(255), nullable=False),
        sa.Column("variety", sa.String(100), nullable=True),
        sa.Column("harvest_date", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.add_column(
        "harvest_batches",
        sa.Column("harvest_id", sa.Integer(), sa.ForeignKey("harvests.id"), nullable=True),
    )
    op.create_index("ix_harvest_batches_harvest_id", "harvest_batches", ["harvest_id"])


def downgrade() -> None:
    op.drop_index("ix_harvest_batches_harvest_id", table_name="harvest_batches")
    op.drop_column("harvest_batches", "harvest_id")
    op.drop_table("harvests")
