"""Phase 1 sells sorted harvests directly: no reservations, no 80% share, no sorting at the centre

The settings of those features go. Their columns (orders.is_reservation, harvest_batches.received_kg,
received_at, sorted_kg, sorting_closed_at, hubs.operator_user_id) stay in the database, unused, so no
data is deleted; phase 2 decides whether reservations come back on them.

Revision ID: 0009
Revises: 0008
"""
from alembic import op
import sqlalchemy as sa

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute(sa.text(
        "DELETE FROM app_settings WHERE key IN "
        "('estimate_visible_pct', 'reservation_mode', 'reservation_auto_cancel', 'reservation_deadline_hour')"
    ))


def downgrade() -> None:
    op.execute(sa.text(
        "INSERT INTO app_settings (key, value, note) VALUES "
        "('estimate_visible_pct', '80', 'Assumption: buyers can reserve this % of the farmer estimate; 100% is stored'), "
        "('reservation_mode', '0', 'Assumption: 1 turns reservations on'), "
        "('reservation_auto_cancel', '0', 'Assumption: 1 cancels reservations the farmer did not deliver by the deadline hour'), "
        "('reservation_deadline_hour', '11', 'Assumption: hour (Greek time) after which an undelivered reservation may be cancelled')"
    ))
