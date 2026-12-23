"""setting for the share of the estimate shown to buyers (phase 1, commit 8)

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.text(
        "INSERT INTO app_settings (key, value, note) VALUES "
        "('estimate_visible_pct', '80', 'Assumption: buyers can reserve this % of the farmer estimate; 100% is stored')"
    ))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM app_settings WHERE key = 'estimate_visible_pct'"))
