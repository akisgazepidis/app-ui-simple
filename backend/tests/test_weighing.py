"""Weighing at pickup (plan 24/12, commit 5): agree, small difference, short beyond 1%, extra kilos handed back."""
from decimal import Decimal

from sqlalchemy import select

from app.auth import hash_password
from app.db import SessionLocal
from app.models import Courier, Shipment
from tests.test_shipping_zones import _buy, _farmer_in_hub, seeded  # noqa: F401 (fixture)

COURIER_PASSWORD = "Courier-pass-123"


def _courier_client(api):
    with SessionLocal() as db:
        db.add(Courier(email="courier@example.com", password_hash=hash_password(COURIER_PASSWORD),
                       full_name="Courier", is_active=True))
        db.commit()
    r = api.c.post("/courier/login", data={"email": "courier@example.com", "password": COURIER_PASSWORD},
                   follow_redirects=False)
    assert r.status_code == 303, r.text
    return api.c


def _pickup_code(order_id):
    with SessionLocal() as db:
        return db.execute(select(Shipment.pickup_code).where(Shipment.order_id == order_id)).scalar_one()


def _order(api, buyer):
    return api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]


def _setup(api, kg="100.00"):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    r = _buy(api, buyer, batch, kg, 1)  # zone B: 0.35 €/kg, minimum €15
    assert r.status_code == 201, r.text
    return buyer, r.json()


def test_weight_agrees(api, seeded):
    buyer, order = _setup(api)
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    assert "Το βάρος συμφωνεί" in c.get(f"/c/{code}").text
    c.post(f"/c/{code}", data={"mode": "agree"}, follow_redirects=False)
    after = _order(api, buyer)
    assert after["status"] == "IN_TRANSIT"
    assert Decimal(after["quantity_kg"]) == Decimal("100.00")
    assert Decimal(after["pickup_weight_kg"]) == Decimal("100.00")
    assert after["ordered_quantity_kg"] is None


def test_up_to_1_percent_less_changes_nothing(api, seeded):
    buyer, order = _setup(api)
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "99,2"}, follow_redirects=False)
    after = _order(api, buyer)
    assert Decimal(after["quantity_kg"]) == Decimal("100.00")
    assert Decimal(after["pickup_weight_kg"]) == Decimal("99.20")
    assert Decimal(after["total_amount"]) == Decimal(order["total_amount"])


def test_short_beyond_1_percent_lowers_the_order_and_freight(api, seeded):
    buyer, order = _setup(api)
    # 100 kg × €1 + freight 100 × 0.35 = €35 → €135
    assert Decimal(order["total_amount"]) == Decimal("135.00")
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "98,5"}, follow_redirects=False)
    assert Decimal(_order(api, buyer)["quantity_kg"]) == Decimal("98.50")


def test_90_of_100_kg_lowers_the_order_and_freight(api, seeded):
    buyer, order = _setup(api)
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "90"}, follow_redirects=False)
    after = _order(api, buyer)
    assert Decimal(after["quantity_kg"]) == Decimal("90.00")
    assert Decimal(after["ordered_quantity_kg"]) == Decimal("100.00")
    assert Decimal(after["subtotal_amount"]) == Decimal("90.00")
    # freight 90 × 0.35 = €31.50
    assert Decimal(after["shipping_amount"]) == Decimal("31.50")
    assert Decimal(after["total_amount"]) == Decimal("121.50")
    assert after["status"] == "IN_TRANSIT"


def test_bad_input_is_refused_and_1_percent_more_changes_nothing(api, seeded):
    buyer, order = _setup(api)
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    r = c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "abc"}, follow_redirects=False)
    assert "error=kg" in r.headers["location"]
    assert _order(api, buyer)["status"] == "ESCROW_LOCKED"
    c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "100,8"}, follow_redirects=False)
    after = _order(api, buyer)
    assert after["status"] == "IN_TRANSIT"
    assert Decimal(after["pickup_weight_kg"]) == Decimal("100.80")
    assert after["returned_kg"] is None


def test_extra_kilos_are_handed_back_to_the_seller(api, seeded):
    buyer, order = _setup(api)
    c = _courier_client(api)
    code = _pickup_code(order["id"])
    # 105 kg: the courier is first told to take 5 kg out; nothing is picked up yet.
    r = c.post(f"/c/{code}", data={"mode": "weighed", f"kg_{order['id']}": "105"}, follow_redirects=False)
    assert r.status_code == 200
    assert "5 kg" in r.text and "Τα επέστρεψα" in r.text
    assert _order(api, buyer)["status"] == "ESCROW_LOCKED"
    # Then they confirm.
    c.post(f"/c/{code}", data={"mode": "removed", f"kg_{order['id']}": "105"}, follow_redirects=False)
    after = _order(api, buyer)
    assert after["status"] == "IN_TRANSIT"
    assert Decimal(after["quantity_kg"]) == Decimal("100.00")
    assert Decimal(after["total_amount"]) == Decimal("135.00")
    assert Decimal(after["pickup_weight_kg"]) == Decimal("105.00")
    assert Decimal(after["returned_kg"]) == Decimal("5.00")
