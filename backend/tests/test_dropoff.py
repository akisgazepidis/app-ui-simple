"""Decision 24/12: an order not handed to the courier by 11:00 the next day is cancelled at no charge."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import text

from app.db import SessionLocal, engine
from app.dropoff import ATHENS, cancel_overdue, dropoff_deadline
from tests.test_purchase_and_rbac import DELIVERY
from tests.test_shipping_zones import _buy, _farmer_in_hub, seeded  # noqa: F401 (fixture)


def _age(order_ids, days=2):
    with engine.begin() as c:
        c.execute(text("UPDATE orders SET created_at = now() - make_interval(days => :d) WHERE id = ANY(:ids)"),
                  {"d": days, "ids": list(order_ids)})


def test_deadline_is_11_greek_time_the_next_day():
    # 22:30 UTC on 24/12 is already 00:30 on 25/12 in Greece: the deadline is 26/12 at 11:00.
    deadline = dropoff_deadline(datetime(2026, 12, 24, 22, 30, tzinfo=timezone.utc)).astimezone(ATHENS)
    assert (deadline.month, deadline.day, deadline.hour, deadline.minute) == (12, 26, 11, 0)


def test_order_waiting_shows_its_deadline_and_late_one_is_cancelled(api, seeded):
    batch = _farmer_in_hub(api, kg="100.00")
    buyer = api.user("buyer")
    order = _buy(api, buyer, batch, "100.00", 1).json()
    mine = api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]
    assert mine["dropoff_deadline"] is not None

    with SessionLocal() as db:
        assert cancel_overdue(db) == []  # not late yet
    _age([order["id"]])
    with SessionLocal() as db:
        messages = cancel_overdue(db)
    assert len(messages) == 2 and {m[3]["type"] for m in messages} == {"order_cancelled"}

    mine = api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]
    assert mine["status"] == "CANCELLED" and mine["dropoff_deadline"] is None
    # The kilos are back on sale (the harvest had sold out).
    lot = api.c.get(f"/batches/{batch['id']}").json()
    assert lot["status"] == "OPEN" and Decimal(lot["remaining_quantity_kg"]) == Decimal("100.00")


def test_handed_over_orders_stay_and_freight_follows_the_orders_left(api, seeded):
    """Two farms at the same courier share one freight; one is late, the other was handed over."""
    first = _farmer_in_hub(api, label="farmer1")
    second = _farmer_in_hub(api, label="farmer2")
    items = [{"batch_id": first["id"], "quantity_kg": "100"}, {"batch_id": second["id"], "quantity_kg": "100"}]
    orders = api.c.post("/orders/checkout", headers=api.h(api.user("buyer")),
                        json={"items": items, "delivery": {**DELIVERY, "delivery_area_id": 1}}).json()
    # Zone B: 200 kg × 0.35 = €70, once for the courier.
    assert sum(Decimal(o["shipping_amount"]) for o in orders) == Decimal("70.00")
    kept, late = orders[1], orders[0]  # the freight sits on the first order
    with engine.begin() as c:
        c.execute(text("UPDATE shipments SET status = 'DROPPED_OFF' WHERE order_id = :id"), {"id": kept["id"]})
    _age([o["id"] for o in orders])
    with SessionLocal() as db:
        cancel_overdue(db)
    with engine.begin() as c:
        rows = dict(c.execute(text("SELECT id, status FROM orders")).all())
        freight = c.execute(text("SELECT shipping_amount FROM orders WHERE id = :id"), {"id": kept["id"]}).scalar()
    assert rows[late["id"]] == "CANCELLED" and rows[kept["id"]] == "ESCROW_LOCKED"
    assert freight == Decimal("35.00")  # 100 kg × 0.35, now on the order left
