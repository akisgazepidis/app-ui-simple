"""One harvest per product and variety per harvest date (decision 24/12)

Existing harvests of the same farm, product, variety and date become one: the categories
move to the oldest harvest and take its lot. A category the oldest already has (same class,
grade and size) is folded into it, with the later price, when the later one has no orders or bids.
A unique index keeps it that way.

Revision ID: 0018
Revises: 0017
"""
from alembic import op
import sqlalchemy as sa

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    groups = bind.execute(sa.text("""
        SELECT array_agg(id ORDER BY id) AS ids FROM harvests
        GROUP BY farm_id, product_name, coalesce(variety, ''), harvest_date
        HAVING count(*) > 1
    """)).all()
    for (ids,) in groups:
        keep, others = ids[0], ids[1:]
        lot = bind.execute(sa.text(
            "SELECT season_key, season_label, lot_number FROM harvest_batches WHERE harvest_id = :h ORDER BY id LIMIT 1"
        ), {"h": keep}).first()
        bind.execute(sa.text("UPDATE harvest_batches SET harvest_id = :keep WHERE harvest_id = ANY(:others)"),
                     {"keep": keep, "others": others})
        if lot is not None:
            bind.execute(sa.text(
                "UPDATE harvest_batches SET season_key = :k, season_label = :l, lot_number = :n WHERE harvest_id = :h"
            ), {"k": lot.season_key, "l": lot.season_label, "n": lot.lot_number, "h": keep})
        bind.execute(sa.text("DELETE FROM harvests WHERE id = ANY(:others)"), {"others": others})

        batches = bind.execute(sa.text("""
            SELECT b.id, b.quality_class, b.quality_grade, lower(coalesce(b.size_label, '')) AS size,
                   b.starting_price_per_kg AS price,
                   (EXISTS (SELECT 1 FROM orders o WHERE o.batch_id = b.id)
                    OR EXISTS (SELECT 1 FROM bids x WHERE x.batch_id = b.id)) AS sold
            FROM harvest_batches b WHERE b.harvest_id = :h ORDER BY b.id
        """), {"h": keep}).all()
        first: dict[tuple, int] = {}
        for b in batches:
            key = (b.quality_class, b.quality_grade, b.size)
            if key not in first:
                first[key] = b.id
                continue
            if b.sold:
                continue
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
        "CREATE UNIQUE INDEX uq_harvest_per_day ON harvests "
        "(farm_id, product_name, coalesce(variety, ''), harvest_date)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_harvest_per_day")
