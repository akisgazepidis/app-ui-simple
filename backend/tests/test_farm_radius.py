import pytest
from sqlalchemy import text

from app.db import engine
from app.geo import distance_km

BATCH = {
    "product_name": "Πορτοκάλια", "quality_grade": "GRADE_A", "packaging_type": "CRATE",
    "total_quantity_kg": "100", "min_order_kg": "30", "starting_price_per_kg": "1",
    "harvest_date": "2026-12-23",
}


@pytest.fixture()
def hub():
    # The tests wipe every table after each run, so the pilot hub is added here.
    with engine.begin() as c:
        c.execute(text("INSERT INTO app_settings(key, value) VALUES ('farm_to_hub_radius_km', '30')"))
        c.execute(text(
            "INSERT INTO hubs(name, kind, region, latitude, longitude, is_active) "
            "VALUES ('Αγρίνιο', 'COOPERATIVE', 'Αιτωλοακαρνανία', 38.6210, 21.4070, true)"))


def _farm(api, farmer, **extra):
    r = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική", **extra})
    assert r.status_code == 201, r.text
    return r.json()


def test_distance_agrinio_athens_is_about_214_km_in_straight_line():
    assert 200 < distance_km(38.62, 21.407, 37.98, 23.72) < 230


def test_farm_inside_radius_gets_hub_and_can_sell(api, hub):
    farmer = api.seller("farmer")
    farm = _farm(api, farmer, latitude=38.70, longitude=21.45)
    assert farm["hub_id"] is not None
    r = api.c.post("/batches", headers=api.h(farmer), json={**BATCH, "farm_id": farm["id"]})
    assert r.status_code == 201, r.text


def test_farm_outside_radius_cannot_sell_until_location_is_corrected(api, hub):
    farmer = api.seller("farmer")
    farm = _farm(api, farmer, latitude=37.98, longitude=23.72, grower_name="Γιώργος")
    assert farm["hub_id"] is None and farm["grower_name"] == "Γιώργος"
    r = api.c.post("/batches", headers=api.h(farmer), json={**BATCH, "farm_id": farm["id"]})
    assert r.status_code == 400
    fixed = api.c.patch(
        f"/farms/{farm['id']}", headers=api.h(farmer), json={"latitude": 38.65, "longitude": 21.40}
    )
    assert fixed.status_code == 200 and fixed.json()["hub_id"] is not None
    r = api.c.post("/batches", headers=api.h(farmer), json={**BATCH, "farm_id": farm["id"]})
    assert r.status_code == 201, r.text


def test_farm_without_location_is_not_blocked(api, hub):
    farmer = api.seller("farmer")
    farm = _farm(api, farmer)
    r = api.c.post("/batches", headers=api.h(farmer), json={**BATCH, "farm_id": farm["id"]})
    assert r.status_code == 201, r.text
