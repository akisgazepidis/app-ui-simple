from decimal import Decimal

from sqlalchemy import text

from app.db import engine
from tests.test_purchase_and_rbac import DELIVERY


def _setup(api, kg="1000.00"):
    farmer = api.user("farmer")
    operator = api.user("operator")
    with engine.begin() as c:
        c.execute(text("INSERT INTO app_settings(key,value) VALUES ('reservation_mode','1')"
                       ",('farm_to_hub_radius_km','30') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value"))
        c.execute(text("INSERT INTO hubs(id,name,kind,region,latitude,longitude,is_active,operator_user_id) "
                       "VALUES (1,'Αγρίνιο','COOPERATIVE','Αιτωλοακαρνανία',38.62,21.407,true,:u)"), {"u": operator["id"]})
    farm = api.c.post("/farms", headers=api.h(farmer), json={
        "name": "F", "region": "Αιτωλοακαρνανία", "latitude": 38.65, "longitude": 21.40}).json()
    b = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": kg, "min_order_kg": "30",
        "starting_price_per_kg": "2", "harvest_date": "2026-12-23"}).json()
    return farmer, operator, b


def _buy(api, buyer, b, kg):
    r = api.c.post(f"/batches/{b['id']}/orders", headers=api.h(buyer), json={"quantity_kg": kg, "delivery": DELIVERY})
    assert r.status_code == 201, r.text
    return r.json()


def test_only_the_hub_operator_can_use_hub_endpoints(api):
    farmer, operator, b = _setup(api)
    assert api.c.post(f"/hub/batches/{b['id']}/receive", headers=api.h(farmer), json={"kg": "10"}).status_code == 404
    assert api.c.get("/hub/batches", headers=api.h(operator)).json()[0]["id"] == b["id"]


def test_short_sorting_cuts_the_last_reservation_and_leftover_goes_on_sale(api):
    farmer, operator, b = _setup(api)
    b1, b2 = api.user("buyer1"), api.user("buyer2")
    o1 = _buy(api, b1, b, "400.00")
    o2 = _buy(api, b2, b, "300.00")
    h = api.h(operator)
    r = api.c.post(f"/hub/batches/{b['id']}/receive", headers=h, json={"kg": "800"})
    assert r.status_code == 200 and Decimal(r.json()["reserved_kg"]) == Decimal("700.00")
    assert api.c.post(f"/orders/{o1['id']}/cancel", headers=api.h(b1)).status_code == 400  # arrived at the centre
    c = api.c.post(f"/hub/batches/{b['id']}/close", headers=h, json={"kg": "550"})
    assert c.status_code == 200, c.text
    orders = {o["id"]: o for o in api.c.get("/buyers/me/orders", headers=api.h(b2)).json()}
    assert Decimal(orders[o2["id"]]["quantity_kg"]) == Decimal("150.00")
    assert Decimal(api.c.get("/buyers/me/orders", headers=api.h(b1)).json()[0]["quantity_kg"]) == Decimal("400.00")
    assert Decimal(api.c.get(f"/batches/{b['id']}").json()["remaining_quantity_kg"]) == Decimal("0.00")


def test_leftover_after_sorting_is_buyable_in_full(api):
    farmer, operator, b = _setup(api)
    b1 = api.user("buyer1")
    _buy(api, b1, b, "300.00")
    h = api.h(operator)
    api.c.post(f"/hub/batches/{b['id']}/receive", headers=h, json={"kg": "900"})
    api.c.post(f"/hub/batches/{b['id']}/close", headers=h, json={"kg": "850"})
    got = api.c.get(f"/batches/{b['id']}").json()
    assert Decimal(got["buyable_quantity_kg"]) == Decimal("550.00")  # no 80% cap after sorting
    assert api.c.post(f"/hub/batches/{b['id']}/close", headers=h, json={"kg": "850"}).status_code == 400
