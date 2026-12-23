from decimal import Decimal

from sqlalchemy import text

from app.db import engine
from tests.test_purchase_and_rbac import DELIVERY


def _batch(api, farmer, kg="1000.00"):
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    return api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": kg, "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"}).json()


def _set(pct):
    with engine.begin() as c:
        c.execute(text("DELETE FROM app_settings WHERE key = 'estimate_visible_pct'"))
        c.execute(text(f"INSERT INTO app_settings(key, value) VALUES ('estimate_visible_pct','{pct}')"))


def test_without_the_setting_everything_is_buyable(api):
    with engine.begin() as c:
        c.execute(text("DELETE FROM app_settings WHERE key = 'estimate_visible_pct'"))
    b = _batch(api, api.user("farmer"))
    assert Decimal(api.c.get(f"/batches/{b['id']}").json()["buyable_quantity_kg"]) == Decimal("1000.00")


def test_buyers_see_and_buy_only_80_percent_of_the_estimate(api):
    _set(80)
    farmer = api.user("farmer")
    b = _batch(api, farmer)
    got = api.c.get(f"/batches/{b['id']}").json()
    assert Decimal(got["total_quantity_kg"]) == Decimal("1000.00")  # 100% stored
    assert Decimal(got["buyable_quantity_kg"]) == Decimal("800.00")
    buyer = api.user("buyer")
    url = f"/batches/{b['id']}/orders"
    assert api.c.post(url, headers=api.h(buyer), json={"quantity_kg": "801.00", "delivery": DELIVERY}).status_code == 400
    assert api.c.post(url, headers=api.h(buyer), json={"quantity_kg": "500.00", "delivery": DELIVERY}).status_code == 201
    after = api.c.get(f"/batches/{b['id']}").json()
    assert Decimal(after["buyable_quantity_kg"]) == Decimal("300.00")
    assert api.c.post(url, headers=api.h(buyer), json={"quantity_kg": "301.00", "delivery": DELIVERY}).status_code == 400
    assert api.c.post(url, headers=api.h(buyer), json={"quantity_kg": "300.00", "delivery": DELIVERY}).status_code == 201
    listed = [x for x in api.c.get("/batches").json() if x["id"] == b["id"]][0]
    assert Decimal(listed["buyable_quantity_kg"]) == Decimal("0.00")
