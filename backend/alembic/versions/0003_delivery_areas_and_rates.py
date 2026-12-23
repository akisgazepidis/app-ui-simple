"""delivery areas, tiered shipping rates, order area (phase 1, commit 7)

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

# ALL NUMBERS BELOW ARE ASSUMPTIONS (υποθέσεις): no carrier quotes yet. Editable in the tables.
RATES = [("A", 0.30, 0.15), ("B", 0.35, 0.20), ("C", 0.45, 0.28)]
AREAS = [  # (name, zone, approximate road km from Agrinio)
    ("Αγρίνιο και Αιτωλοακαρνανία", "A", 30), ("Πάτρα", "A", 110), ("Ιωάννινα", "A", 150),
    ("Αθήνα", "B", 300), ("Θεσσαλονίκη", "B", 430), ("Λάρισα", "B", 330),
    ("Ηράκλειο", "C", 700), ("Αλεξανδρούπολη", "C", 750),
]


def upgrade() -> None:
    areas = op.create_table(
        "delivery_areas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("distance_zone", sa.String(1), nullable=False),
        sa.Column("road_km", sa.Integer()),
        sa.UniqueConstraint("hub_id", "name"),
    )
    rates = op.create_table(
        "shipping_rates",
        sa.Column("distance_zone", sa.String(1), primary_key=True),
        sa.Column("first_kg_price", sa.Numeric(8, 4), nullable=False),
        sa.Column("extra_kg_price", sa.Numeric(8, 4), nullable=False),
    )
    op.add_column("orders", sa.Column("delivery_area_id", sa.Integer(), sa.ForeignKey("delivery_areas.id")))
    op.bulk_insert(rates, [{"distance_zone": z, "first_kg_price": a, "extra_kg_price": b} for z, a, b in RATES])
    op.bulk_insert(sa.table("app_settings", sa.column("key"), sa.column("value"), sa.column("note")),
                   [{"key": "freight_break_kg", "value": "500", "note": "Όριο κλιμακωτής χρέωσης (kg)"}])
    hub_id = op.get_bind().execute(sa.text("SELECT id FROM hubs ORDER BY id LIMIT 1")).scalar()
    if hub_id is not None:
        op.bulk_insert(areas, [{"hub_id": hub_id, "name": n, "distance_zone": z, "road_km": k} for n, z, k in AREAS])


def downgrade() -> None:
    op.execute("DELETE FROM app_settings WHERE key = 'freight_break_kg'")
    op.drop_column("orders", "delivery_area_id")
    op.drop_table("shipping_rates")
    op.drop_table("delivery_areas")
