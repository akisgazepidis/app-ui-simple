"""Every category belongs to a harvest; one category per quality and size in a harvest

Categories from before the harvests table (harvest_id NULL) join the harvest of their farm,
product, variety and date, which is made when there is none; they take its lot. Inside a
harvest, a repeated category (same class, grade and size) is folded into the first, with the
later price, when the later one has no orders or bids. A unique index keeps both rules.

Revision ID: 0019
Revises: 0018
"""
from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    orphans = bind.execute(sa.text("""
        SELECT farm_id, product_name, coalesce(variety, '') AS variety, harvest_date,
               array_agg(id ORDER BY id) AS ids, min(product_id) AS product_id
        FROM harvest_batches WHERE harvest_id IS NULL
        GROUP BY farm_id, product_name, coalesce(variety, ''), harvest_date
    """)).all()
    for o in orphans:
        harvest_id = bind.execute(sa.text("""
            SELECT id FROM harvests WHERE farm_id = :f AND product_name = :p
              AND coalesce(variety, '') = :v AND harvest_date = :d
        """), {"f": o.farm_id, "p": o.product_name, "v": o.variety, "d": o.harvest_date}).scalar()
        if harvest_id is None:
            harvest_id = bind.execute(sa.text("""
                INSERT INTO harvests (farm_id, product_id, product_name, variety, harvest_date)
                VALUES (:f, :pid, :p, :v, :d) RETURNING id
            """), {"f": o.farm_id, "pid": o.product_id, "p": o.product_name,
                   "v": o.variety or None, "d": o.harvest_date}).scalar()
        bind.execute(sa.text("UPDATE harvest_batches SET harvest_id = :h WHERE id = ANY(:ids)"),
                     {"h": harvest_id, "ids": o.ids})
        lot = bind.execute(sa.text(
            "SELECT season_key, season_label, lot_number FROM harvest_batches WHERE harvest_id = :h ORDER BY id LIMIT 1"
        ), {"h": harvest_id}).first()
        bind.execute(sa.text(
            "UPDATE harvest_batches SET season_key = :k, season_label = :l, lot_number = :n WHERE harvest_id = :h"
        ), {"k": lot.season_key, "l": lot.season_label, "n": lot.lot_number, "h": harvest_id})

    # Repeated categories inside a harvest.
    rows = bind.execute(sa.text("""
        SELECT b.id, b.harvest_id, coalesce(b.quality_class, '') AS klass, b.quality_grade AS grade,
               lower(coalesce(b.size_label, '')) AS size,
               (EXISTS (SELECT 1 FROM orders o WHERE o.batch_id = b.id)
                OR EXISTS (SELECT 1 FROM bids x WHERE x.batch_id = b.id)) AS sold
        FROM harvest_batches b ORDER BY b.harvest_id, b.id
    """)).all()
    first: dict[tuple, int] = {}
    for b in rows:
        key = (b.harvest_id, b.klass, b.grade, b.size)
        if key not in first:
            first[key] = b.id
            continue
        if b.sold:
            raise RuntimeError(f"Category {b.id} repeats {first[key]} in harvest {b.harvest_id} and has orders")
        bind.execute(sa.text("""
            UPDATE harvest_batches AS t SET
                total_quantity_kg = t.total_quantity_kg + s.total_quantity_kg,
                remaining_quantity_kg = t.remaining_quantity_kg + s.remaining_quantity_kg,
                starting_price_per_kg = s.starting_price_per_kg,
                status = CASE WHEN t.status = 'SOLD_OUT' THEN 'OPEN' ELSE t.status END
            FROM harvest_batches AS s WHERE t.id = :t AND s.id = :s
        """), {"t": first[key], "s": b.id})
        bind.execute(sa.text("DELETE FROM harvest_batches WHERE id = :s"), {"s": b.id})

    op.execute(
        "CREATE UNIQUE INDEX uq_category_per_harvest ON harvest_batches "
        "(harvest_id, coalesce(quality_class, ''), quality_grade, lower(coalesce(size_label, '')))"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_category_per_harvest")
