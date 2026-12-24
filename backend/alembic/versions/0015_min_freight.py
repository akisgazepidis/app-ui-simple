"""Minimum freight of €15 per collection centre (decision 24/12)

30 kg in zone A bring about €9 of freight, while a carrier stop costs about €15.
The 30 kg minimum stays; the freight per centre is never less than this setting.

Revision ID: 0015
Revises: 0014
"""
from alembic import op
import sqlalchemy as sa

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.bulk_insert(
        sa.table("app_settings", sa.column("key"), sa.column("value"), sa.column("note")),
        [{"key": "min_freight_eur", "value": "15", "note": "Ελάχιστη χρέωση μεταφορικών ανά κέντρο (€)"}],
    )


def downgrade() -> None:
    op.execute("DELETE FROM app_settings WHERE key = 'min_freight_eur'")
