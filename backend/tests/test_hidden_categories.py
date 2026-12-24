import re
from pathlib import Path

from app.hidden_products import HIDDEN_CATEGORIES, HIDDEN_PRODUCTS, is_hidden_product

HIDDEN_VISIBLE_CATEGORY_PRODUCTS = HIDDEN_PRODUCTS  # hidden products inside visible categories
MOBILE_DATA = Path(__file__).resolve().parents[2] / "mobile" / "src" / "data"


def _mobile_products_by_category():
    text = (MOBILE_DATA / "earthProducts.ts").read_text(encoding="utf-8")
    body = text[text.index("CATEGORY_PRODUCTS = {") : text.index("} as const")]
    found = {}
    for m in re.finditer(r'^  "?([^"\n:]+?)"?: \[\n(.*?)^  \],', body, re.S | re.M):
        found[m.group(1)] = re.findall(r'"([^"]+)"', m.group(2))
    return found


def test_backend_list_matches_the_mobile_app():
    mobile = _mobile_products_by_category()
    assert sum(len(v) for v in mobile.values()) == 107
    expected = {name for cat in HIDDEN_CATEGORIES for name in mobile[cat]}
    ts = (MOBILE_DATA / "earthProducts.ts").read_text(encoding="utf-8")
    block = ts[ts.index("HIDDEN_EARTH_PRODUCTS") :]
    block = block[: block.index("];")]
    extra = set(re.findall(r'"([^"]+)"', block))
    assert len(extra) == 15 and "Ρύζι" in extra and "Σιτάρι" in extra
    assert expected | extra == set(HIDDEN_PRODUCTS)
    categories_ts = (MOBILE_DATA / "earthProductCategories.ts").read_text(encoding="utf-8")
    hidden_block = categories_ts[categories_ts.index("HIDDEN_EARTH_CATEGORIES") :]
    hidden_block = hidden_block[: hidden_block.index("];")]
    assert set(re.findall(r'"([^"]+)"', hidden_block)) == set(HIDDEN_CATEGORIES)


def test_visible_products_are_not_hidden():
    mobile = _mobile_products_by_category()
    for category in ("Φρούτα & καρποί", "Λαχανικά", "Ξηροί καρποί", "Όσπρια", "Δημητριακά"):
        assert not any(
            is_hidden_product(name)
            for name in mobile[category]
            if name not in HIDDEN_VISIBLE_CATEGORY_PRODUCTS
        )
    assert not is_hidden_product("Πορτοκάλια") and not is_hidden_product("Ακτινίδια")


def test_hidden_product_cannot_be_added(api):
    farmer = api.seller("farmer")
    farm = api.c.post(
        "/farms", headers=api.h(farmer), json={"name": "F", "region": "Αιτωλοακαρνανία"}
    ).json()

    one = api.c.post(
        f"/farms/{farm['id']}/products", headers=api.h(farmer), json={"name": "Βαμβάκι"}
    )
    bulk = api.c.post(
        f"/farms/{farm['id']}/products/bulk",
        headers=api.h(farmer),
        json=[{"name": "Πορτοκάλια"}, {"name": " καπνός "}],
    )
    batch = api.c.post(
        "/batches",
        headers=api.h(farmer),
        json={
            "farm_id": farm["id"], "product_name": "Μανιτάρια", "quality_grade": "GRADE_A",
            "packaging_type": "CRATE", "total_quantity_kg": "50", "min_order_kg": "10",
            "starting_price_per_kg": "2", "harvest_date": "2026-12-23",
        },
    )

    assert (one.status_code, bulk.status_code, batch.status_code) == (400, 400, 400), (one.text, bulk.text, batch.text)
    ok = api.c.post(
        f"/farms/{farm['id']}/products", headers=api.h(farmer), json={"name": "Ακτινίδια"}
    )
    assert ok.status_code == 201, ok.text
