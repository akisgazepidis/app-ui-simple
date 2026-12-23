from decimal import Decimal

from tests.conftest import DELIVERY


def buy(api, buyer, batch_id, kg):
    return api.c.post(
        f"/batches/{batch_id}/orders",
        headers=api.h(buyer),
        json={"quantity_kg": kg, "delivery": DELIVERY},
    )


def test_purchase_deducts_stock_and_charges_current_shipping(api):
    farmer, batch = api.farmer_with_batch(kg="200.00", min_kg="100.00", price="2.00")
    buyer = api.user("buyer")

    r = buy(api, buyer, batch["id"], "100.00")

    assert r.status_code == 201, r.text
    order = r.json()
    assert Decimal(order["subtotal_amount"]) == Decimal("200.00")
    # Documents today's flat fee; the per-kg transport commit replaces this value.
    assert Decimal(order["shipping_amount"]) == Decimal("50.00")
    left = api.c.get(f"/batches/{batch['id']}").json()
    assert Decimal(left["remaining_quantity_kg"]) == Decimal("100.00")


def test_below_minimum_and_over_stock_are_rejected(api):
    _farmer, batch = api.farmer_with_batch(kg="200.00", min_kg="100.00")
    buyer = api.user("buyer")

    # Phase 1: the minimum is 30 kg per collection centre (app_settings default), not per lot.
    assert buy(api, buyer, batch["id"], "29.00").status_code == 400
    assert buy(api, buyer, batch["id"], "250.00").status_code == 400
    left = api.c.get(f"/batches/{batch['id']}").json()
    assert Decimal(left["remaining_quantity_kg"]) == Decimal("200.00")


def test_farmer_cannot_buy_own_batch(api):
    farmer, batch = api.farmer_with_batch()
    assert buy(api, farmer, batch["id"], "50.00").status_code == 403


def test_buying_requires_login(api):
    _farmer, batch = api.farmer_with_batch()
    r = api.c.post(
        f"/batches/{batch['id']}/orders", json={"quantity_kg": "50.00", "delivery": DELIVERY}
    )
    assert r.status_code == 401


def test_only_farmers_can_create_batches(api):
    buyer = api.user("buyer")
    r = api.c.post(
        "/batches",
        headers=api.h(buyer),
        json={
            "farm_id": 1, "product_name": "X", "quality_grade": "GRADE_A",
            "packaging_type": "CRATE", "total_quantity_kg": "10", "min_order_kg": "5",
            "starting_price_per_kg": "1", "harvest_date": "2026-12-23",
        },
    )
    assert r.status_code == 403


def test_cart_from_one_farmer_pays_shipping_once(api):
    farmer, first = api.farmer_with_batch(product="Πορτοκάλια")
    # second lot from the same farmer
    farm_id = first["farm_id"]
    second = api.c.post(
        "/batches",
        headers=api.h(farmer),
        json={
            "farm_id": farm_id, "product_name": "Λεμόνια", "quality_grade": "GRADE_A",
            "packaging_type": "CRATE", "total_quantity_kg": "100", "min_order_kg": "10",
            "starting_price_per_kg": "1", "harvest_date": "2026-12-23",
        },
    ).json()
    buyer = api.user("buyer")

    r = api.c.post(
        "/orders/checkout",
        headers=api.h(buyer),
        json={
            "items": [
                {"batch_id": first["id"], "quantity_kg": "30"},
                {"batch_id": second["id"], "quantity_kg": "20"},
            ],
            "delivery": DELIVERY,
        },
    )

    assert r.status_code == 201, r.text
    shipping = sorted(Decimal(o["shipping_amount"]) for o in r.json())
    assert shipping == [Decimal("0.00"), Decimal("50.00")]


def test_minimum_counts_all_products_from_one_hub_together(api):
    _f1, b1 = api.farmer_with_batch(kg="100.00", product="Πορτοκάλια")
    _f2, b2 = api.farmer_with_batch(kg="100.00", product="Μήλα")
    buyer = api.user("buyer")
    # Both farms have no location, so they share the "no hub" group: 20 + 15 = 35 kg is enough.
    r = api.c.post(
        "/orders/checkout",
        headers=api.h(buyer),
        json={"items": [{"batch_id": b1["id"], "quantity_kg": "20.00"},
                        {"batch_id": b2["id"], "quantity_kg": "15.00"}], "delivery": DELIVERY},
    )
    assert r.status_code == 201, r.text
    low = api.c.post(
        "/orders/checkout",
        headers=api.h(buyer),
        json={"items": [{"batch_id": b1["id"], "quantity_kg": "10.00"},
                        {"batch_id": b2["id"], "quantity_kg": "10.00"}], "delivery": DELIVERY},
    )
    assert low.status_code == 400


def test_order_over_five_tonnes_is_rejected(api):
    _f, batch = api.farmer_with_batch(kg="9000.00")
    buyer = api.user("buyer")
    assert buy(api, buyer, batch["id"], "5001.00").status_code == 400
