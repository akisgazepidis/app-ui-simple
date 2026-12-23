from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import text

from app.db import engine
from app.reservations import cancel_overdue_reservations
from app.db import SessionLocal
from tests.test_purchase_and_rbac import DELIVERY


def _set(**kv):
    with engine.begin() as c:
        for k, v in kv.items():
            c.execute(text("DELETE FROM app_settings WHERE key=:k"), {"k": k})
            c.execute(text("INSERT INTO app_settings(key,value) VALUES (:k,:v)"), {"k": k, "v": str(v)})


def _batch(api, farmer, kg="1000.00", day="2026-12-23"):
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    return api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": kg, "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": day}).json()


def _buy(api, buyer, b, kg="100.00"):
    return api.c.post(f"/batches/{b['id']}/orders", headers=api.h(buyer), json={"quantity_kg": kg, "delivery": DELIVERY})


def _left(api, b):
    return Decimal(api.c.get(f"/batches/{b['id']}").json()["remaining_quantity_kg"])


def test_default_is_direct_purchase_and_cannot_be_cancelled(api):
    b = _batch(api, api.user("farmer")); buyer = api.user("buyer")
    r = _buy(api, buyer, b)
    assert r.json()["is_reservation"] is False
    assert api.c.post(f"/orders/{r.json()['id']}/cancel", headers=api.h(buyer)).status_code == 400


def test_reservation_can_be_cancelled_and_gives_kilos_back(api):
    _set(reservation_mode=1)
    b = _batch(api, api.user("farmer")); buyer = api.user("buyer")
    r = _buy(api, buyer, b, "1000.00")
    assert r.json()["is_reservation"] is True
    assert _left(api, b) == 0
    other = api.user("buyer2")
    assert api.c.post(f"/orders/{r.json()['id']}/cancel", headers=api.h(other)).status_code == 404
    c = api.c.post(f"/orders/{r.json()['id']}/cancel", headers=api.h(buyer))
    assert c.status_code == 200 and c.json()["status"] == "CANCELLED"
    assert _left(api, b) == Decimal("1000.00")
    assert api.c.get(f"/batches/{b['id']}").json()["status"] == "OPEN"
    assert api.c.post(f"/orders/{r.json()['id']}/cancel", headers=api.h(buyer)).status_code == 400


def test_no_cancel_after_harvest_reached_the_centre(api):
    _set(reservation_mode=1)
    b = _batch(api, api.user("farmer")); buyer = api.user("buyer")
    oid = _buy(api, buyer, b).json()["id"]
    with engine.begin() as c:
        c.execute(text("UPDATE shipments SET status='DROPPED_OFF' WHERE order_id=:o"), {"o": oid})
    assert api.c.post(f"/orders/{oid}/cancel", headers=api.h(buyer)).status_code == 400


def test_auto_cancel_is_off_unless_switched_on(api):
    _set(reservation_mode=1)
    b = _batch(api, api.user("farmer"), day="2026-12-23"); buyer = api.user("buyer")
    oid = _buy(api, buyer, b).json()["id"]
    late = datetime(2026, 12, 23, 12, 0, tzinfo=timezone.utc)  # 14:00 in Greece
    with SessionLocal() as db:
        assert cancel_overdue_reservations(db, late) == []
    _set(reservation_auto_cancel=1, reservation_deadline_hour=11)
    with SessionLocal() as db:
        assert cancel_overdue_reservations(db, datetime(2026, 12, 23, 8, 0, tzinfo=timezone.utc)) == []  # 10:00 Greece
        assert cancel_overdue_reservations(db, late) == [oid]
    assert _left(api, b) == Decimal("1000.00")
