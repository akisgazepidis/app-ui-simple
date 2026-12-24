"""The seller declares their own sorter (phase 1 plan 24/12, commit 2)

Existing sellers start without it and declare it in their personal details
before listing a new harvest.

Revision ID: 0010
Revises: 0009
"""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("has_sorter", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "has_sorter")
