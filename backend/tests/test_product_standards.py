from app.product_standards import STANDARDS, standard_for


def _batch(api, farmer, farm_id, product, **extra):
    body = {
        "farm_id": farm_id, "product_name": product, "packaging_type": "CRATE",
        "total_quantity_kg": "100", "min_order_kg": "30", "starting_price_per_kg": "1",
        "harvest_date": "2026-12-23", **extra,
    }
    return api.c.post("/batches", headers=api.h(farmer), json=body)


def _farm(api):
    farmer = api.seller("farmer")
    r = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αιτωλοακαρνανία"})
    return farmer, r.json()["id"]


def test_standard_product_takes_a_class_and_keeps_the_old_grade_in_step(api):
    farmer, farm = _farm(api)
    r = _batch(api, farmer, farm, "Ακτινίδια", quality_class="EXTRA", size_label="95 g")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["quality_class"] == "EXTRA" and body["quality_grade"] == "GRADE_A"
    assert body["size_label"] == "95 g"


def test_old_app_version_sending_only_a_grade_still_works(api):
    farmer, farm = _farm(api)
    r = _batch(api, farmer, farm, "Μήλα", quality_grade="GRADE_B")
    assert r.status_code == 201, r.text
    assert r.json()["quality_class"] == "CLASS_I"


def test_standard_product_without_any_quality_is_refused_and_bad_class_too(api):
    farmer, farm = _farm(api)
    assert _batch(api, farmer, farm, "Μήλα").status_code == 422
    assert _batch(api, farmer, farm, "Μήλα", quality_class="CLASS_X").status_code == 422


def test_product_without_a_standard_keeps_the_old_grade_and_needs_it(api):
    farmer, farm = _farm(api)
    assert _batch(api, farmer, farm, "Πατάτες").status_code == 422
    r = _batch(api, farmer, farm, "Πατάτες", quality_grade="GRADE_C")
    assert r.status_code == 201 and r.json()["quality_class"] is None


def test_size_is_refused_where_the_rule_is_not_verified_yet(api):
    farmer, farm = _farm(api)
    r = _batch(api, farmer, farm, "Γκρέιπφρουτ", quality_class="CLASS_I", size_label="60 mm")
    assert r.status_code == 422


def test_standards_endpoint_and_sources(api):
    r = api.c.get("/product-standards")
    assert r.status_code == 200
    names = {p["product"] for p in r.json()}
    assert {"Μήλα", "Ντομάτες", "Ακτινίδια", "Πορτοκάλια", "Μαρούλι", "Αχλάδια"} <= names
    for name, spec in STANDARDS.items():
        assert spec["source"].startswith("https://") and spec["check"] in ("primary", "secondary", "listed")
    assert standard_for(" μήλα ")["check"] == "primary"


def test_lettuce_has_only_two_classes(api):
    farmer, farm = _farm(api)
    assert _batch(api, farmer, farm, "Μαρούλι", quality_class="EXTRA").status_code == 422
    assert _batch(api, farmer, farm, "Μαρούλι", quality_class="CLASS_I").status_code == 201
    assert standard_for("Μαρούλι")["classes"] == ["CLASS_I", "CLASS_II"]


def test_old_grade_a_on_lettuce_becomes_class_i(api):
    farmer, farm = _farm(api)
    r = _batch(api, farmer, farm, "Μαρούλι", quality_grade="GRADE_A")
    assert r.status_code == 201 and r.json()["quality_class"] == "CLASS_I"


def test_unece_standards_cucumbers_onions_potatoes():
    assert standard_for("Αγγούρια")["classes"] == ["EXTRA", "CLASS_I", "CLASS_II"]
    assert standard_for("Κρεμμύδια")["classes"] == ["CLASS_I", "CLASS_II"]
    assert standard_for("Πατάτες")["classes"] == []  # the potato standard has no classes
    assert standard_for("Πατάτες")["level"] == "unece"


def test_potatoes_keep_the_letter_grade_and_take_a_size(api):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    base = {"farm_id": farm["id"], "product_name": "Πατάτες", "packaging_type": "CRATE", "total_quantity_kg": "100",
            "min_order_kg": "30", "starting_price_per_kg": "1", "harvest_date": "2026-12-23"}
    assert api.c.post("/batches", headers=api.h(farmer), json=base).status_code == 422  # a grade is needed
    r = api.c.post("/batches", headers=api.h(farmer), json={**base, "quality_grade": "GRADE_B", "size_label": "35×35 mm"})
    assert r.status_code == 201, r.text
    assert r.json()["quality_class"] is None and r.json()["size_label"] == "35×35 mm"


def test_unece_melons_have_two_classes_and_garlic_three():
    assert standard_for("Πεπόνια")["classes"] == ["CLASS_I", "CLASS_II"]
    assert standard_for("Σκόρδα")["classes"] == ["EXTRA", "CLASS_I", "CLASS_II"]
    assert standard_for("Καρπούζια")["level"] == "unece" and standard_for("Ρόδια")["size_codes"]["E"]
    assert "2024-03" in standard_for("Πεπόνια")["source"]


def test_more_unece_standards_have_three_classes():
    for name in ("Καρότα", "Κολοκυθάκια", "Μελιτζάνες", "Καρύδια"):
        assert standard_for(name)["classes"] == ["EXTRA", "CLASS_I", "CLASS_II"], name


def test_stone_fruit_figs_chestnuts_cauliflower_leeks():
    for name in ("Κεράσια", "Βερίκοκα", "Δαμάσκηνα", "Σύκα", "Κάστανα", "Κουνουπίδι"):
        assert standard_for(name)["classes"] == ["EXTRA", "CLASS_I", "CLASS_II"], name
    assert standard_for("Πράσα")["classes"] == ["CLASS_I", "CLASS_II"]


def test_cabbage_broccoli_peas_leafy_have_two_classes_nuts_three():
    for name in ("Λάχανο", "Μπρόκολο", "Αρακάς", "Σπανάκι", "Ρόκα"):
        assert standard_for(name)["classes"] == ["CLASS_I", "CLASS_II"], name
    for name in ("Φουντούκια", "Αμύγδαλα", "Φιστίκια"):
        assert standard_for(name)["classes"] == ["EXTRA", "CLASS_I", "CLASS_II"], name


def test_a_standard_without_sizing_refuses_a_size(api):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    r = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Αρακάς", "quality_class": "CLASS_I", "size_label": "5 mm",
        "packaging_type": "CRATE", "total_quantity_kg": "100", "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"})
    assert r.status_code == 422
