"""Phase 1 (decision 24/12): the seller takes the order to the courier of their area

There is no collection centre in between any more: freight runs from the seller's area (where
their courier is) to the delivery area, so a delivery area needs its own place instead of a zone
per centre. Each area gets rough coordinates and the landmass it is on (a sea crossing costs more).

The centre's columns (hubs, farms.hub_id, delivery_areas.hub_id / distance_zone / road_km) stay
in the database, unused, like the phase-2 columns of 0009; the app no longer reads them.

Revision ID: 0020
Revises: 0019
"""
from alembic import op
import sqlalchemy as sa

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

PLACES = {
    "Αγρίνιο και Αιτωλοακαρνανία": (38.62, 21.41, "mainland"),
    "Πάτρα": (38.25, 21.73, "mainland"),
    "Ιωάννινα": (39.66, 20.85, "mainland"),
    "Αθήνα": (37.98, 23.73, "mainland"),
    "Θεσσαλονίκη": (40.64, 22.94, "mainland"),
    "Λάρισα": (39.64, 22.42, "mainland"),
    "Ηράκλειο": (35.34, 25.13, "crete"),
    "Αλεξανδρούπολη": (40.85, 25.87, "mainland"),
}


def upgrade() -> None:
    op.add_column("delivery_areas", sa.Column("latitude", sa.Float(), nullable=True))
    op.add_column("delivery_areas", sa.Column("longitude", sa.Float(), nullable=True))
    op.add_column("delivery_areas", sa.Column("landmass", sa.String(60), nullable=False,
                                              server_default="mainland"))
    op.alter_column("delivery_areas", "hub_id", nullable=True)
    op.alter_column("delivery_areas", "distance_zone", nullable=True)
    bind = op.get_bind()
    # One row per area name (they were per centre; there was only the Agrinio one).
    bind.execute(sa.text("""
        DELETE FROM delivery_areas d USING delivery_areas k
        WHERE d.name = k.name AND d.id > k.id
          AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.delivery_area_id = d.id)
    """))
    for name, (lat, lon, land) in PLACES.items():
        bind.execute(sa.text(
            "UPDATE delivery_areas SET latitude = :lat, longitude = :lon, landmass = :land WHERE name = :n"
        ), {"lat": lat, "lon": lon, "land": land, "n": name})
    op.execute("DELETE FROM app_settings WHERE key = 'farm_to_hub_radius_km'")


def downgrade() -> None:
    op.drop_column("delivery_areas", "landmass")
    op.drop_column("delivery_areas", "longitude")
    op.drop_column("delivery_areas", "latitude")
