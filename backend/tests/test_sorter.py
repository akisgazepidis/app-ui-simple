"""Phase 1: only a seller who declared their own sorter can list a harvest."""
from datetime import date

BATCH = {
    "product_name": "Πορτοκάλια",
    "quality_grade": "GRADE_A",
    "packaging_type": "CRATE",
    "total_quantity_kg": "100",
    "min_order_kg": "30",
    "starting_price_per_kg": "1",
    "harvest_date": date.today().isoformat(),
}


def _farm(api, user):
    r = api.c.post("/farms", headers=api.h(user), json={"name": "F", "region": "Αιτωλοακαρνανία"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_new_users_have_no_sorter(api):
    user = api.user("farmer")
    assert api.c.get("/profile/me", headers=api.h(user)).json()["has_sorter"] is False


def test_harvest_refused_without_sorter(api):
    user = api.user("farmer")
    farm_id = _farm(api, user)
    r = api.c.post("/batches", headers=api.h(user), json={**BATCH, "farm_id": farm_id})
    assert r.status_code == 409
    assert "διαλογέα" in r.json()["detail"]


def test_declaring_the_sorter_allows_the_harvest(api):
    user = api.user("farmer")
    farm_id = _farm(api, user)
    r = api.c.patch("/profile/me", headers=api.h(user), json={"has_sorter": True})
    assert r.status_code == 200 and r.json()["has_sorter"] is True
    r = api.c.post("/batches", headers=api.h(user), json={**BATCH, "farm_id": farm_id})
    assert r.status_code == 201, r.text


def test_other_profile_edits_keep_the_declaration(api):
    user = api.seller("farmer")
    r = api.c.patch("/profile/me", headers=api.h(user), json={"full_name": "Νέο όνομα", "has_sorter": None})
    assert r.json()["has_sorter"] is True


def test_withdrawing_the_declaration_stops_new_harvests(api):
    user = api.seller("farmer")
    farm_id = _farm(api, user)
    api.c.patch("/profile/me", headers=api.h(user), json={"has_sorter": False})
    r = api.c.post("/batches", headers=api.h(user), json={**BATCH, "farm_id": farm_id})
    assert r.status_code == 409
