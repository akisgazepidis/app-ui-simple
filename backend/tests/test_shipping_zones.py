from decimal import Decimal

import pytest
from sqlalchemy import text

from app.db import engine
from tests.test_purchase_and_rbac import DELIVERY


@pytest.fixture()
def seeded():
    with engine.begin() as c:
        c.execute(text("INSERT INTO app_settings(key, value) VALUES ('freight_break_kg','500'),"
                       "('min_order_kg_per_hub','30'),('min_order_kg_far','100'),('max_order_kg','5000'),"
                       "('farm_to_hub_radius_km','30')"))
        c.execute(text("INSERT INTO hubs(id, name, kind, region, latitude, longitude, is_active) "
                       "VALUES (1,'Αγρίνιο','COOPERATIVE','Αιτωλοακαρνανία',38.62,21.407,true)"))
        c.execute(text("INSERT INTO shipping_rates VALUES ('A',0.30,0.15),('B',0.35,0.20),('C',0.45,0.28)"))
        c.execute(text("INSERT INTO delivery_areas(id, hub_id, name, distance_zone) VALUES "
                       "(1,1,'Αθήνα','B'),(2,1,'Ηράκλειο','C')"))


def _farmer_in_hub(api, kg="3000.00"):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={
        "name": "F", "region": "Αιτωλοακαρνανία", "latitude": 38.65, "longitude": 21.40}).json()
    assert farm["hub_id"] == 1
    b = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": kg, "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"})
    assert b.status_code == 201, b.text
    return b.json()


def _buy(api, buyer, batch, kg, area):
    return api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(buyer),
                      json={"quantity_kg": kg, "delivery": {**DELIVERY, "delivery_area_id": area}})


def test_pricing_is_tiered_zone_b_1000kg_is_275(api, seeded):
    r = api.c.get("/pricing", params={"area_id": 1, "kg": "1000"})
    assert r.status_code == 200
    assert Decimal(r.json()["shipping_amount"]) == Decimal("275.00")


def test_order_with_area_charges_tiered_freight_once(api, seeded):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    r = _buy(api, buyer, batch, "1000.00", 1)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("275.00")


def test_far_area_needs_100kg(api, seeded):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    assert _buy(api, buyer, batch, "60.00", 2).status_code == 400
    assert _buy(api, buyer, batch, "60.00", 1).status_code == 201


def test_unknown_area_is_refused_and_old_flat_fee_still_works(api, seeded):
    batch = _farmer_in_hub(api)
    buyer = api.user("buyer")
    assert _buy(api, buyer, batch, "50.00", 999).status_code == 400
    r = _buy(api, buyer, batch, "50.00", None)
    assert r.status_code == 201 and Decimal(r.json()["shipping_amount"]) == Decimal("50.00")


def test_farm_without_a_hub_is_charged_by_the_zone_of_the_area(api, seeded):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    b = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "500", "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"}).json()
    buyer = api.user("buyer")
    r = _buy(api, buyer, b, "100.00", 1)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("35.00")


def test_small_orders_pay_the_minimum_freight_of_15(api, seeded):
    # 30 kg in zone B is 30 × 0.35 = €10.50, below the €15 minimum per collection centre.
    r = api.c.get("/pricing", params={"area_id": 1, "kg": "30"})
    assert Decimal(r.json()["shipping_amount"]) == Decimal("15.00")
    assert Decimal(r.json()["min_freight_amount"]) == Decimal("15.00")
    batch = _farmer_in_hub(api)
    r = _buy(api, api.user("buyer"), batch, "30.00", 1)
    assert r.status_code == 201, r.text
    assert Decimal(r.json()["shipping_amount"]) == Decimal("15.00")


def test_checkout_quote_is_what_the_cart_purchase_charges(api, seeded):
    """Plan 24/12, commit 6: the checkout asks /pricing/quote with the whole cart; freight is per
    collection centre, so two centres pay two freights (here the €15 minimum each)."""
    in_hub = _farmer_in_hub(api)
    farmer = api.seller("farmer2")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "G", "region": "Αττική"}).json()
    no_hub = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "500", "starting_price_per_kg": "1",
        "harvest_date": "2026-12-23"}).json()
    items = [{"batch_id": in_hub["id"], "quantity_kg": "40"}, {"batch_id": no_hub["id"], "quantity_kg": "40"}]

    q = api.c.post("/pricing/quote", json={"area_id": 1, "items": items})
    assert q.status_code == 200, q.text
    # 40 kg × 0.35 = €14 → €15 minimum, once per centre.
    assert Decimal(q.json()["shipping_amount"]) == Decimal("30.00")

    buyer = api.user("buyer")
    r = api.c.post("/orders/checkout", headers=api.h(buyer),
                   json={"items": items, "delivery": {**DELIVERY, "delivery_area_id": 1}})
    assert r.status_code == 201, r.text
    assert sum(Decimal(o["shipping_amount"]) for o in r.json()) == Decimal(q.json()["shipping_amount"])

    # A far area below its minimum: a clear message before the purchase.
    q = api.c.post("/pricing/quote", json={"area_id": 2, "items": items})
    assert q.status_code == 400 and "100 kg" in q.json()["detail"]


def test_cart_areas_quote_messages_and_short_form(api, seeded):
    """Decision 24/12: the cart picks the area. It lists only the areas the cart's collection
    centre serves, says clearly when a zone has no rate or the cart is under the minimum,
    and the form needs only name, address and phone (the city is the area)."""
    batch = _farmer_in_hub(api)
    with engine.begin() as c:
        c.execute(text("INSERT INTO hubs(id, name, kind, region, latitude, longitude, is_active) "
                       "VALUES (2,'Άλλο','COOPERATIVE','Αττική',37.9,23.7,true)"))
        c.execute(text("INSERT INTO delivery_areas(id, hub_id, name, distance_zone) VALUES "
                       "(3,2,'Λάρισα','B'),(4,1,'Πάτρα','D')"))

    areas = api.c.get("/delivery-areas", params={"batch_ids": [batch["id"]]}).json()
    assert [a["name"] for a in areas] == ["Αθήνα", "Ηράκλειο", "Πάτρα"]  # not hub 2's Λάρισα

    def quote(area, kg):
        return api.c.post("/pricing/quote", json={
            "area_id": area, "items": [{"batch_id": batch["id"], "quantity_kg": kg}]})

    q = quote(4, "100")  # zone D has no rate
    assert q.status_code == 400 and "τιμή μεταφοράς" in q.json()["detail"] and "Πάτρα" in q.json()["detail"]
    q = quote(1, "20")
    assert q.status_code == 400 and "30 kg" in q.json()["detail"]

    buyer = api.user("buyer")
    short = {"name": "Εστιατόριο", "phone": "2100000000", "address": "Οδός 1", "delivery_area_id": 1}
    r = api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(buyer),
                   json={"quantity_kg": "40", "delivery": short})
    assert r.status_code == 201, r.text
    with engine.begin() as c:
        city = c.execute(text("SELECT delivery_city FROM orders WHERE id = :id"), {"id": r.json()["id"]}).scalar()
    assert city == "Αθήνα"
