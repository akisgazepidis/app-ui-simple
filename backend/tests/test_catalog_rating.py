"""Farmer cards show the farmer's stars instead of the place (decision 25/12)."""
from tests.test_problem_window import _delivered
from tests.test_purchase_and_rbac import DELIVERY


def test_catalog_carries_the_farmer_rating(api):
    farmer, buyer = api.seller("farmer"), api.user("buyer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    assert api.c.post(f"/farms/{farm['id']}/products", headers=api.h(farmer), json={"name": "Πατάτες"}).status_code == 201
    batch = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "500", "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"}).json()
    order = api.c.post(f"/batches/{batch['id']}/orders", headers=api.h(buyer),
                       json={"quantity_kg": "100", "delivery": DELIVERY}).json()

    def mine():
        return [i for i in api.c.get("/catalog").json() if i["farmer_id"] == farmer["id"]]

    assert mine() and all(i["farmer_rating_count"] == 0 and i["farmer_rating_average"] is None for i in mine())

    _delivered(order["id"], 1)
    r = api.c.post(f"/orders/{order['id']}/rating", headers=api.h(buyer), json={"stars": 4})
    assert r.status_code == 201, r.text
    assert all(i["farmer_rating_count"] == 1 and i["farmer_rating_average"] == 4.0 for i in mine())
