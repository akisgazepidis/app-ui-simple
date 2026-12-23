"""reservations: order flag and settings (phase 1, commit 9)

Revision ID: 0006
Revises: 0005
"""
from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

SETTINGS = [
    ("reservation_mode", "0", "Assumption: 1 turns reservations on (buyer can cancel until the harvest reaches the centre); 0 keeps direct purchase"),
    ("reservation_auto_cancel", "0", "Assumption: 1 cancels reservations the farmer did not deliver by the deadline hour; off until the person decides"),
    ("reservation_deadline_hour", "11", "Assumption: hour (Greek time) on the harvest date after which an undelivered reservation may be cancelled"),
]


def upgrade() -> None:
    op.add_column("orders", sa.Column("is_reservation", sa.Boolean(), nullable=False, server_default="false"))
    for key, value, note in SETTINGS:
        op.execute(sa.text("INSERT INTO app_settings (key, value, note) VALUES (:k, :v, :n)").bindparams(k=key, v=value, n=note))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM app_settings WHERE key IN ('reservation_mode','reservation_auto_cancel','reservation_deadline_hour')"))
    op.drop_column("orders", "is_reservation")
