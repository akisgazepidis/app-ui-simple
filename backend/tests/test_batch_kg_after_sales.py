"""Changing a harvest's kilos after sales (plan 24/12, commit 6): never below what was sold."""
from decimal import Decimal

from tests.test_purchase_and_rbac import DELIVERY


def test_kilos_cannot_drop_below_what_was_sold(api):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={
        "name": "F", "region": "Αιτωλοακαρνανία", "latitude": 38.65, "longitude": 21.40}).json()
    batch = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "500", "starting_price_per_kg": "1",
        "harvest_date": "2026-12-23"}).json()
    buyer = api.user("buyer")
    r = api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(buyer),
                   json={"quantity_kg": "200", "delivery": DELIVERY})
    assert r.status_code == 201, r.text

    # Below the 200 kg sold: refused, with a message the farmer can read.
    r = api.c.patch(f"/batches/{batch['id']}", headers=api.h(farmer), json={"total_quantity_kg": "150"})
    assert r.status_code == 400
    assert "200 kg" in r.json()["detail"]

    # Exactly what was sold: allowed, nothing left to sell.
    r = api.c.patch(f"/batches/{batch['id']}", headers=api.h(farmer), json={"total_quantity_kg": "200"})
    assert r.status_code == 200, r.text
    assert Decimal(r.json()["remaining_quantity_kg"]) == Decimal("0")
    assert r.json()["status"] == "SOLD_OUT"

    # More again: the extra kilos are back on sale.
    r = api.c.patch(f"/batches/{batch['id']}", headers=api.h(farmer), json={"total_quantity_kg": "350"})
    assert Decimal(r.json()["remaining_quantity_kg"]) == Decimal("150")
    assert r.json()["status"] == "OPEN"
