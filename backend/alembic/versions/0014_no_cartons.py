"""Harvests come in crates or sacks only (decision 24/12)

The seller lists the harvest after sorting and before any packing, so cartons are not
offered. Existing harvests in cartons become crates. The enum value stays in the
database type so older rows and downgrades keep working.

Revision ID: 0014
Revises: 0013
"""
from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE harvest_batches SET packaging_type = 'CRATE' WHERE packaging_type = 'CARTON'"))


def downgrade() -> None:
    pass
