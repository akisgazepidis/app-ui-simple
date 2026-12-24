"""Sellers who already sell count as having declared their sorter (decision 24/12)

Revision ID: 0011
Revises: 0010
"""
from alembic import op
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE users SET has_sorter = true WHERE farmer_enabled"))


def downgrade() -> None:
    # Which sellers had it before is not known; leave the declarations as they are.
    pass
