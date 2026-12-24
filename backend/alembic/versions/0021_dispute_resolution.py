"""Complaints page (commit 7): the outcome of a disputed order

The platform owner settles a DISPUTED order: a full refund or a percentage of the products. The
order then closes; refund_amount says what goes back to the buyer.

Revision ID: 0021
Revises: 0020
"""
from alembic import op
import sqlalchemy as sa

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("refund_amount", sa.Numeric(10, 2), nullable=True))
    op.add_column("orders", sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "resolved_at")
    op.drop_column("orders", "refund_amount")
