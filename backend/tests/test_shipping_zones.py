"""Freight in phase 1 (decision 24/12): the seller takes the order to the courier of the farm's
area, and freight runs from that area to the delivery area, once per courier (pickup point)."""
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.db import engine
from tests.test_purchase_and_rbac import DELIVERY


@pytest.fixture()
def seeded():
    with engine.begin() as c:
        c.execute(text("INSERT INTO app_settings(key, value) VALUES ('freight_break_kg','500'),"
                       "('min_order_kg_per_hub','30'),('min_order_kg_far','100'),('max_order_kg','5000')"))
        c.execute(text("INSERT INTO shipping_rates VALUES ('A',0.30,0.15),('B',0.35,0.20),('C',0.45,0.28)"))
        c.execute(text("INSERT INTO delivery_areas(id, name, latitude, longitude, landmass) VALUES "
                       "(1,'Αθήνα',37.98,23.73,'mainland'),(2,'Ηράκλειο',35.34,25.13,'crete')"))


def _farmer_in_hub(api, kg="3000.00", region="Αιτωλοακαρνανία", label="farmer"):
    """A seller whose farm is in `region` (tests/conftest.py gives it a courier), with one harvest."""
    farmer = api.seller(label)
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": region}).json()
    b = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": kg, "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"})
    assert b.status_code == 201, b.text
    return b.json()


def _buy(api, buyer, batch, kg, area):
    return api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(buyer),
                      json={"quantity_kg": kg, "delivery": {**DELIVERY, "delivery_area_id": area}})


def _quote(api, area, items):
    return api.c.post("/pricing/quote", json={"area_id": area, "items": items})


def test_freight_runs_from_the_sellers_area_tiered(api, seeded):
    # Αιτωλοακαρνανία → Αθήνα is about 300 km by road: zone B. 500 × 0.35 + 500 × 0.20 = €275.
    batch = _farmer_in_hub(api)
    r = _buy(api, api.user("buyer"), batch, "1000.00", 1)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("275.00")


def test_the_same_area_from_another_place_is_another_zone(api, seeded):
    # From Αττική to Αθήνα is zone A: 100 × 0.30 = €30.
    batch = _farmer_in_hub(api, region="Αττική")
    q = _quote(api, 1, [{"batch_id": batch["id"], "quantity_kg": "100"}])
    assert q.status_code == 200, q.text
    assert Decimal(q.json()["shipping_amount"]) == Decimal("30.00")


def test_sea_crossing_is_zone_c_and_needs_100kg(api, seeded):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    r = _buy(api, buyer, batch, "60.00", 2)
    assert r.status_code == 400 and "100 kg" in r.json()["detail"]
    r = _buy(api, buyer, batch, "100.00", 2)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("45.00")


def test_unknown_area_is_refused_and_old_flat_fee_still_works(api, seeded):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    assert _buy(api, buyer, batch, "50.00", 999).status_code == 400
    r = _buy(api, buyer, batch, "50.00", None)
    assert r.status_code == 201 and Decimal(r.json()["shipping_amount"]) == Decimal("50.00")


def test_small_orders_pay_the_minimum_freight_of_15(api, seeded):
    # 30 kg in zone B is 30 × 0.35 = €10.50, below the €15 minimum per pickup point.
    assert Decimal(api.c.get("/pricing").json()["min_freight_amount"]) == Decimal("15.00")
    batch = _farmer_in_hub(api)
    r = _buy(api, api.user("buyer"), batch, "30.00", 1)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("15.00")


def test_checkout_quote_is_what_the_cart_purchase_charges(api, seeded):
    """Two sellers in two areas are two pickup points: two freights (here the €15 minimum each)."""
    aitolia = _farmer_in_hub(api)
    attiki = _farmer_in_hub(api, region="Αττική", label="farmer2")
    items = [{"batch_id": aitolia["id"], "quantity_kg": "40"}, {"batch_id": attiki["id"], "quantity_kg": "40"}]

    q = _quote(api, 1, items)
    assert q.status_code == 200, q.text
    assert Decimal(q.json()["shipping_amount"]) == Decimal("30.00")

    r = api.c.post("/orders/checkout", headers=api.h(api.user("buyer")),
                   json={"items": items, "delivery": {**DELIVERY, "delivery_area_id": 1}})
    assert r.status_code == 201, r.text
    assert sum(Decimal(o["shipping_amount"]) for o in r.json()) == Decimal(q.json()["shipping_amount"])

    # A far area below its minimum: a clear message before the purchase.
    q = _quote(api, 2, items)
    assert q.status_code == 400 and "100 kg" in q.json()["detail"]


def test_one_seller_two_farms_in_two_areas_are_two_parcels(api, seeded):
    """A parcel is per farm: the same seller with farms in two areas takes them to two couriers."""
    farmer = api.seller("farmer")
    ids = []
    for region in ("Αιτωλοακαρνανία", "Αττική"):
        farm = api.c.post("/farms", headers=api.h(farmer), json={"name": region, "region": region}).json()
        b = api.c.post("/batches", headers=api.h(farmer), json={
            "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
            "packaging_type": "CRATE", "total_quantity_kg": "500", "starting_price_per_kg": "1",
            "harvest_date": "2026-12-23"}).json()
        ids.append(b["id"])
    items = [{"batch_id": i, "quantity_kg": "100"} for i in ids]
    r = api.c.post("/orders/checkout", headers=api.h(api.user("buyer")),
                   json={"items": items, "delivery": {**DELIVERY, "delivery_area_id": 1}})
    assert r.status_code == 201, r.text
    # Zone B 100 × 0.35 = 35 and zone A 100 × 0.30 = 30.
    assert sorted(Decimal(o["shipping_amount"]) for o in r.json()) == [Decimal("30.00"), Decimal("35.00")]
    with engine.begin() as c:
        codes = c.execute(text("SELECT count(DISTINCT pickup_code), count(DISTINCT courier_id) FROM shipments")).one()
    assert tuple(codes) == (2, 2)


def test_cart_areas_quote_messages_and_short_form(api, seeded):
    """The cart lists every area, says clearly when a zone has no rate or the cart is under the
    minimum, and the form needs only name, address and phone (the city is the area)."""
    batch = _farmer_in_hub(api)
    assert [a["name"] for a in api.c.get("/delivery-areas").json()] == ["Αθήνα", "Ηράκλειο"]

    line = [{"batch_id": batch["id"], "quantity_kg": "20"}]
    q = _quote(api, 1, line)
    assert q.status_code == 400 and "30 kg" in q.json()["detail"]

    with engine.begin() as c:
        c.execute(text("DELETE FROM shipping_rates WHERE distance_zone = 'C'"))
    q = _quote(api, 2, [{"batch_id": batch["id"], "quantity_kg": "200"}])
    assert q.status_code == 400 and "τιμή μεταφοράς" in q.json()["detail"] and "Ηράκλειο" in q.json()["detail"]

    short = {"name": "Εστιατόριο", "phone": "2100000000", "address": "Οδός 1", "delivery_area_id": 1}
    r = api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(api.user("buyer")),
                   json={"quantity_kg": "40", "delivery": short})
    assert r.status_code == 201, r.text
    with engine.begin() as c:
        city = c.execute(text("SELECT delivery_city FROM orders WHERE id = :id"), {"id": r.json()["id"]}).scalar()
    assert city == "Αθήνα"


def test_a_farm_in_an_area_without_courier_cannot_list_a_harvest(api, seeded):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Χανιά"}).json()
    r = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "100", "starting_price_per_kg": "1",
        "harvest_date": "2026-12-23"})
    assert r.status_code == 400 and "μεταφορέας" in r.json()["detail"] and "Χανιά" in r.json()["detail"]
    # Moved to an area with a courier, the same farm can sell.
    api.c.patch(f"/farms/{farm['id']}", headers=api.h(farmer), json={"region": "Αιτωλοακαρνανία"})
    r = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "100", "starting_price_per_kg": "1",
        "harvest_date": "2026-12-23"})
    assert r.status_code == 201, r.text
