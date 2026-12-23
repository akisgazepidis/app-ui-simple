"""24-hour problem window and photo on a reported problem (phase 1, commit 12)

Revision ID: 0008
Revises: 0007
"""
from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("shipments", sa.Column("dispute_photo_key", sa.String(255)))
    op.execute(sa.text(
        "INSERT INTO app_settings (key, value, note) VALUES "
        "('problem_window_hours', '24', 'Decided: the buyer can report a problem with a photo within 24 hours of delivery; 0 means no limit')"
    ))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM app_settings WHERE key = 'problem_window_hours'"))
    op.drop_column("shipments", "dispute_photo_key")
