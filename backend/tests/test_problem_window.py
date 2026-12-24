import io
from datetime import datetime, timedelta, timezone

from PIL import Image
from sqlalchemy import text

from app.db import engine
from tests.test_purchase_and_rbac import DELIVERY


def _order(api, buyer):
    farmer = api.seller("farmer")
    farm = api.c.post("/farms", headers=api.h(farmer), json={"name": "F", "region": "Αττική"}).json()
    b = api.c.post("/batches", headers=api.h(farmer), json={
        "farm_id": farm["id"], "product_name": "Πατάτες", "quality_grade": "GRADE_A",
        "packaging_type": "CRATE", "total_quantity_kg": "500", "min_order_kg": "30",
        "starting_price_per_kg": "1", "harvest_date": "2026-12-23"}).json()
    r = api.c.post(f"/batches/{b['id']}/orders", headers=api.h(buyer), json={"quantity_kg": "100", "delivery": DELIVERY}).json()
    with engine.begin() as c:
        return r, c.execute(text("SELECT tracking_token FROM shipments WHERE order_id=:o"), {"o": r["id"]}).scalar_one()


def _delivered(order_id, hours_ago):
    with engine.begin() as c:
        c.execute(text("UPDATE shipments SET status='DELIVERED', delivered_at=:t WHERE order_id=:o"),
                  {"t": datetime.now(timezone.utc) - timedelta(hours=hours_ago), "o": order_id})
        c.execute(text("UPDATE orders SET status='DELIVERED' WHERE id=:o"), {"o": order_id})


def _window(v):
    with engine.begin() as c:
        c.execute(text("DELETE FROM app_settings WHERE key='problem_window_hours'"))
        c.execute(text("INSERT INTO app_settings(key,value) VALUES ('problem_window_hours',:v)"), {"v": str(v)})


def test_problem_after_24_hours_is_refused(api):
    _window(24)
    buyer = api.user("buyer")
    o, token = _order(api, buyer)
    _delivered(o["id"], 30)
    r = api.c.post(f"/shipments/{token}/dispute", headers=api.h(buyer), json={"dispute_reason": "χαλασμένα"})
    assert r.status_code == 400


def test_problem_within_24_hours_is_accepted_and_photo_can_be_attached(api, monkeypatch):
    _window(24)
    buyer = api.user("buyer")
    o, token = _order(api, buyer)
    _delivered(o["id"], 5)
    assert api.c.post(f"/shipments/{token}/dispute", headers=api.h(buyer), json={"dispute_reason": "χαλασμένα"}).status_code == 200

    stored = {}

    class FakeS3:
        def head_bucket(self, **k): pass
        def create_bucket(self, **k): pass
        def put_object(self, **k): stored.update(k)

    import app.main as m
    monkeypatch.setattr(m, "_get_avatar_s3_client", lambda: FakeS3())
    buf = io.BytesIO(); Image.new("RGB", (40, 40), "red").save(buf, "JPEG")
    r = api.c.post(f"/shipments/{token}/dispute-photo", headers=api.h(buyer),
                   files={"file": ("p.jpg", buf.getvalue(), "image/jpeg")})
    assert r.status_code == 200, r.text
    assert r.json()["has_dispute_photo"] is True and stored["Key"].startswith("problems/")
    other = api.user("other")
    buf2 = io.BytesIO(); Image.new("RGB", (4, 4)).save(buf2, "JPEG")
    assert api.c.post(f"/shipments/{token}/dispute-photo", headers=api.h(other),
                      files={"file": ("p.jpg", buf2.getvalue(), "image/jpeg")}).status_code == 404


def test_a_failed_photo_can_be_sent_again_without_a_new_report(api, monkeypatch):
    """Plan 24/12, commit 6: the report is in, the photo failed; the order shows it is missing
    and the buyer sends only the photo again."""
    from botocore.exceptions import ClientError

    _window(24)
    buyer = api.user("buyer")
    o, token = _order(api, buyer)
    _delivered(o["id"], 5)
    assert api.c.post(f"/shipments/{token}/dispute", headers=api.h(buyer), json={"dispute_reason": "χαλασμένα"}).status_code == 200

    class BrokenS3:
        def head_bucket(self, **k): pass
        def put_object(self, **k): raise ClientError({"Error": {"Code": "500"}}, "PutObject")

    class FakeS3:
        def head_bucket(self, **k): pass
        def put_object(self, **k): pass

    import app.main as m
    buf = io.BytesIO(); Image.new("RGB", (40, 40), "red").save(buf, "JPEG")
    photo = {"file": ("p.jpg", buf.getvalue(), "image/jpeg")}

    monkeypatch.setattr(m, "_get_avatar_s3_client", lambda: BrokenS3())
    r = api.c.post(f"/shipments/{token}/dispute-photo", headers=api.h(buyer), files=photo)
    assert r.status_code == 502 and "Δοκίμασε ξανά" in r.json()["detail"]
    mine = api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]
    assert mine["status"] == "DISPUTED" and mine["has_dispute_photo"] is False

    # A second report is refused, but the photo alone goes through.
    assert api.c.post(f"/shipments/{token}/dispute", headers=api.h(buyer), json={"dispute_reason": "ξανά"}).status_code == 400
    monkeypatch.setattr(m, "_get_avatar_s3_client", lambda: FakeS3())
    assert api.c.post(f"/shipments/{token}/dispute-photo", headers=api.h(buyer), files=photo).status_code == 200
    assert api.c.get("/buyers/me/orders", headers=api.h(buyer)).json()[0]["has_dispute_photo"] is True
