"""A sorted harvest listed with several categories, each with its own kilos and price."""
from datetime import date


def _farm(api, seller):
    r = api.c.post("/farms", headers=api.h(seller), json={"name": "F", "region": "Αιτωλοακαρνανία"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _harvest(farm_id, categories, product="Μήλα"):
    return {
        "farm_id": farm_id,
        "product_name": product,
        "packaging_type": "CRATE",
        "harvest_date": date.today().isoformat(),
        "categories": categories,
    }


def test_harvest_with_three_categories(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "300", "price_per_kg": "1.20"},
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "500", "price_per_kg": "0.90"},
        {"quality_class": "CLASS_II", "total_quantity_kg": "20", "price_per_kg": "0.50"},
    ]))
    assert r.status_code == 201, r.text
    body = r.json()
    cats = body["categories"]
    assert [c["quality_class"] for c in cats] == ["EXTRA", "CLASS_I", "CLASS_II"]
    assert [c["remaining_quantity_kg"] for c in cats] == ["300.00", "500.00", "20.00"]
    assert [c["starting_price_per_kg"] for c in cats] == ["1.20", "0.90", "0.50"]
    # one lot number for the whole harvest
    assert len({c["lot_number"] for c in cats}) == 1
    assert all(c["harvest_id"] == body["id"] for c in cats)
    # no minimum per harvest (decision 24/12)
    assert "min_order_kg" not in cats[2]

    again = api.c.get(f"/harvests/{body['id']}").json()
    assert len(again["categories"]) == 3


def test_each_category_is_sold_from_its_own_stock(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    cats = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "2.00"},
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "200", "price_per_kg": "1.00"},
    ])).json()["categories"]
    buyer = api.user("buyer")
    from tests.conftest import DELIVERY
    r = api.c.post(f"/batches/{cats[1]['id']}/orders", headers=api.h(buyer),
                   json={"quantity_kg": "50", "delivery": DELIVERY})
    assert r.status_code == 201, r.text
    assert r.json()["unit_price_per_kg"] == "1.00"
    assert api.c.get(f"/batches/{cats[0]['id']}").json()["remaining_quantity_kg"] == "100.00"
    assert api.c.get(f"/batches/{cats[1]['id']}").json()["remaining_quantity_kg"] == "150.00"


def test_same_category_twice_is_refused(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "100", "price_per_kg": "1"},
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "50", "price_per_kg": "1"},
    ]))
    assert r.status_code == 422


def test_product_without_classes_uses_grades(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_grade": "GRADE_A", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "3"},
        {"quality_grade": "GRADE_B", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "2"},
    ], product="Πατάτες"))
    assert r.status_code == 201, r.text
    assert [c["quality_grade"] for c in r.json()["categories"]] == ["GRADE_A", "GRADE_B"]


def test_harvest_needs_the_sorter(api):
    user = api.user("farmer")
    farm_id = _farm(api, user)
    r = api.c.post("/harvests", headers=api.h(user), json=_harvest(farm_id, [
        {"quality_class": "CLASS_I", "total_quantity_kg": "100", "price_per_kg": "1"},
    ]))
    assert r.status_code == 409


def test_invalid_class_is_refused(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "GOLD", "total_quantity_kg": "100", "price_per_kg": "1"},
    ]))
    assert r.status_code == 422


def test_orders_and_sales_show_the_category(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    cats = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "2.00"},
        {"quality_class": "CLASS_I", "size_label": "65–70 mm", "total_quantity_kg": "200", "price_per_kg": "1.00"},
    ])).json()["categories"]
    buyer = api.user("buyer")
    from tests.conftest import DELIVERY
    r = api.c.post(f"/batches/{cats[0]['id']}/orders", headers=api.h(buyer),
                   json={"quantity_kg": "40", "delivery": DELIVERY})
    assert r.status_code == 201, r.text
    mine = api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]
    assert (mine["quality_class"], mine["size_label"], mine["lot_number"]) == ("EXTRA", "75–80 mm", cats[0]["lot_number"])
    sales = api.c.get("/farmers/me/sales", headers=api.h(seller))
    assert sales.status_code == 200, sales.text
    assert sales.json()[0]["quality_class"] == "EXTRA"


def test_size_must_be_one_of_the_product_ranges(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "CLASS_I", "size_label": "μεγάλα", "total_quantity_kg": "100", "price_per_kg": "1"},
    ]))
    assert r.status_code == 422
    assert "70–75 mm" in r.json()["detail"]


def test_size_is_required_unless_the_standard_allows_mixed(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    # Class I apples must be sized
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "CLASS_I", "total_quantity_kg": "100", "price_per_kg": "1"},
    ]))
    assert r.status_code == 422
    # Class II apples may be mixed sizes
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "CLASS_II", "total_quantity_kg": "100", "price_per_kg": "1"},
    ]))
    assert r.status_code == 201, r.text


def test_standards_list_the_size_ranges(api):
    apples = next(p for p in api.c.get("/product-standards").json() if p["product"] == "Μήλα")
    assert apples["size_ranges"][0] == "60–65 mm"
    assert apples["unsized_classes"] == ["CLASS_II"]


def test_lower_quality_cannot_cost_more_in_the_same_size(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "1.00"},
        {"quality_class": "CLASS_II", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "1.10"},
    ]))
    assert r.status_code == 422
    assert "Κατηγορία ΙΙ 75–80 mm" in r.json()["detail"]

    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_grade": "GRADE_A", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "2"},
        {"quality_grade": "GRADE_C", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "3"},
    ], product="Πατάτες"))
    assert r.status_code == 422


def test_different_sizes_and_equal_prices_are_allowed(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "65–70 mm", "total_quantity_kg": "100", "price_per_kg": "1.00"},
        {"quality_class": "CLASS_I", "size_label": "80–85 mm", "total_quantity_kg": "100", "price_per_kg": "1.20"},
        {"quality_class": "CLASS_I", "size_label": "65–70 mm", "total_quantity_kg": "100", "price_per_kg": "1.00"},
    ]))
    assert r.status_code == 201, r.text


def test_price_edit_keeps_the_order(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    cats = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "1.20"},
        {"quality_class": "CLASS_I", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "0.90"},
    ])).json()["categories"]
    r = api.c.patch(f"/batches/{cats[1]['id']}", headers=api.h(seller), json={"starting_price_per_kg": "1.30"})
    assert r.status_code == 422
    assert api.c.get(f"/batches/{cats[1]['id']}").json()["starting_price_per_kg"] == "0.90"
    r = api.c.patch(f"/batches/{cats[0]['id']}", headers=api.h(seller), json={"starting_price_per_kg": "1.00"})
    assert r.status_code == 200, r.text


def test_olives_use_the_ioc_categories_and_count_per_kg(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "181–200 /kg", "total_quantity_kg": "100", "price_per_kg": "3"},
        {"quality_class": "CLASS_I", "size_label": "201–230 /kg", "total_quantity_kg": "100", "price_per_kg": "2.5"},
    ], product="Ελιές"))
    assert r.status_code == 201, r.text
    r = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "total_quantity_kg": "100", "price_per_kg": "3"},
    ], product="Ελιές"))
    assert r.status_code == 422


def test_a_carton_from_an_old_app_becomes_a_crate(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    body = _harvest(farm_id, [
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "100", "price_per_kg": "1"},
    ])
    body["packaging_type"] = "CARTON"
    r = api.c.post("/harvests", headers=api.h(seller), json=body)
    assert r.status_code == 201, r.text
    assert r.json()["categories"][0]["packaging_type"] == "CRATE"


def test_default_prices_follow_the_quality(api):
    prices = api.c.get("/default-prices").json()
    apples = prices["Μήλα"]
    assert set(apples) == {"EXTRA", "CLASS_I", "CLASS_II"}
    assert float(apples["EXTRA"]) > float(apples["CLASS_I"]) > float(apples["CLASS_II"])
    assert set(prices["Κρεμμύδια"]) == {"CLASS_I", "CLASS_II"}  # onions have no Extra
    assert set(prices["Φασόλια"]) == {"GRADE_A", "GRADE_B", "GRADE_C"}  # no EU standard


def test_one_harvest_per_product_per_date(api):
    """Decision 24/12: saving the same product on the same date adds to that harvest; a category
    it already has gets the kilos added and the new price. Another date is another harvest."""
    seller = api.seller()
    farm_id = _farm(api, seller)
    first = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "100", "price_per_kg": "1.50"},
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "200", "price_per_kg": "1.00"},
    ])).json()
    again = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "50", "price_per_kg": "1.40"},
        {"quality_class": "CLASS_II", "size_label": "65–70 mm", "total_quantity_kg": "80", "price_per_kg": "0.50"},
    ]))
    assert again.status_code == 201, again.text
    body = again.json()
    assert body["id"] == first["id"]
    cats = {c["quality_class"]: c for c in body["categories"]}
    assert len(cats) == 3
    assert cats["EXTRA"]["total_quantity_kg"] == "150.00"
    assert cats["EXTRA"]["remaining_quantity_kg"] == "150.00"
    assert cats["EXTRA"]["starting_price_per_kg"] == "1.40"
    assert len({c["lot_number"] for c in body["categories"]}) == 1

    other_day = _harvest(farm_id, [
        {"quality_class": "EXTRA", "size_label": "75–80 mm", "total_quantity_kg": "10", "price_per_kg": "1.50"}])
    other_day["harvest_date"] = "2026-12-01"
    other = api.c.post("/harvests", headers=api.h(seller), json=other_day).json()
    assert other["id"] != first["id"]

    # Moving it onto a date that already has a harvest is refused, with a clear message.
    r = api.c.patch(f"/batches/{other['categories'][0]['id']}", headers=api.h(seller),
                    json={"harvest_date": date.today().isoformat()})
    assert r.status_code == 409 and "Υπάρχει ήδη σοδειά" in r.json()["detail"]
    # Another free date moves the whole harvest.
    r = api.c.patch(f"/batches/{cats['CLASS_I']['id']}", headers=api.h(seller), json={"harvest_date": "2026-12-02"})
    assert r.status_code == 200, r.text
    moved = api.c.get(f"/harvests/{first['id']}").json()
    assert moved["harvest_date"] == "2026-12-02"
    assert {c["harvest_date"] for c in moved["categories"]} == {"2026-12-02"}


def test_the_old_single_category_endpoint_follows_the_same_rule(api):
    """POST /batches (older apps) joins the harvest of that product and date, and adds to its category."""
    seller = api.seller()
    farm_id = _farm(api, seller)
    harvest = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_class": "CLASS_I", "size_label": "70–75 mm", "total_quantity_kg": "100", "price_per_kg": "1.00"},
    ])).json()
    r = api.c.post("/batches", headers=api.h(seller), json={
        "farm_id": farm_id, "product_name": "Μήλα", "quality_class": "CLASS_I", "quality_grade": "GRADE_B",
        "size_label": "70–75 mm", "packaging_type": "CRATE", "total_quantity_kg": "40",
        "starting_price_per_kg": "1.10", "harvest_date": date.today().isoformat()})
    assert r.status_code == 201, r.text
    assert r.json()["id"] == harvest["categories"][0]["id"]
    assert r.json()["total_quantity_kg"] == "140.00"
    assert r.json()["harvest_id"] == harvest["id"]


def test_a_quality_change_cannot_repeat_a_category_of_the_harvest(api):
    seller = api.seller()
    farm_id = _farm(api, seller)
    cats = api.c.post("/harvests", headers=api.h(seller), json=_harvest(farm_id, [
        {"quality_grade": "GRADE_A", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "1.00"},
        {"quality_grade": "GRADE_B", "size_label": "45–55 mm", "total_quantity_kg": "100", "price_per_kg": "0.80"},
    ], product="Πατάτες")).json()["categories"]
    r = api.c.patch(f"/batches/{cats[1]['id']}", headers=api.h(seller), json={"quality_grade": "GRADE_A"})
    assert r.status_code == 409 and "ήδη κατηγορία" in r.json()["detail"]
