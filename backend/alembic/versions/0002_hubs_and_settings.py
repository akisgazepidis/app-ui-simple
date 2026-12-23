"""hubs, app_settings, farm location and hub link (phase 1, commit 3)

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

# Starting values: ASSUMPTIONS (υποθέσεις), see the checklist. Changeable in the table.
SETTINGS = [
    ("min_order_kg_per_hub", "30", "Ελάχιστα κιλά ανά κέντρο, όλα τα προϊόντα μαζί"),
    ("min_order_kg_far", "100", "Ελάχιστα κιλά πάνω από 500 km"),
    ("far_distance_km", "500", "Όριο απόστασης για το παραπάνω"),
    ("max_order_kg", "5000", "Ανώτατο όριο παραγγελίας (5 τόνοι)"),
    ("farm_to_hub_radius_km", "30", "Ακτίνα φάρμας από το κέντρο"),
]


def upgrade() -> None:
    hubs = op.create_table(
        "hubs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False, server_default="COOPERATIVE"),
        sa.Column("region", sa.String(100), nullable=False),
        sa.Column("address", sa.String(255)),
        sa.Column("latitude", sa.Numeric(9, 6)),
        sa.Column("longitude", sa.Numeric(9, 6)),
        sa.Column("operator_user_id", sa.Integer(), sa.ForeignKey("users.id")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    settings = op.create_table(
        "app_settings",
        sa.Column("key", sa.String(100), primary_key=True),
        sa.Column("value", sa.String(255), nullable=False),
        sa.Column("note", sa.String(255)),
    )
    op.add_column("farms", sa.Column("latitude", sa.Numeric(9, 6)))
    op.add_column("farms", sa.Column("longitude", sa.Numeric(9, 6)))
    op.add_column("farms", sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id")))
    op.add_column("farms", sa.Column("grower_name", sa.String(255)))
    op.bulk_insert(settings, [{"key": k, "value": v, "note": n} for k, v, n in SETTINGS])
    # Pilot hub. Coordinates are approximate (assumption); the operator is linked later.
    op.bulk_insert(hubs, [{
        "name": "Κέντρο συλλογής Αγρινίου", "kind": "COOPERATIVE", "region": "Αιτωλοακαρνανία",
        "latitude": 38.6210, "longitude": 21.4070, "is_active": True,
    }])


def downgrade() -> None:
    for col in ("grower_name", "hub_id", "longitude", "latitude"):
        op.drop_column("farms", col)
    op.drop_table("app_settings")
    op.drop_table("hubs")
