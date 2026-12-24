"""Complaints page (commit 7): only the platform owner settles disputed orders."""
from decimal import Decimal

from sqlalchemy import text

from app.db import engine
from tests.conftest import PASSWORD
from tests.test_problem_window import _delivered, _order, _window


def _disputed(api):
    _window(24)
    buyer = api.user("buyer")
    order, token = _order(api, buyer)
    _delivered(order["id"], 2)
    r = api.c.post(f"/shipments/{token}/dispute", headers=api.h(buyer), json={"dispute_reason": "χαλασμένα"})
    assert r.status_code == 200, r.text
    return buyer, order


def _sign_in(api, user):
    return api.c.post("/admin/login", data={"email": user["email"], "password": PASSWORD}, follow_redirects=False)


def test_only_the_owner_gets_in(api, monkeypatch):
    owner, stranger = api.user("owner"), api.user("stranger")
    monkeypatch.setenv("ADMIN_EMAILS", owner["email"])
    api.c.cookies.clear()

    assert api.c.get("/admin/disputes", follow_redirects=False).headers["location"] == "/admin/login"
    assert _sign_in(api, stranger).status_code == 401
    assert api.c.get("/admin/disputes", follow_redirects=False).status_code == 303

    assert _sign_in(api, owner).status_code == 303
    assert api.c.get("/admin/disputes").status_code == 200

    # Taking the email out ends access at once.
    monkeypatch.setenv("ADMIN_EMAILS", "")
    assert api.c.get("/admin/disputes", follow_redirects=False).status_code == 303
    api.c.cookies.clear()


def test_percentage_refund_closes_the_order(api, monkeypatch):
    owner = api.user("owner")
    monkeypatch.setenv("ADMIN_EMAILS", owner["email"])
    api.c.cookies.clear()
    buyer, order = _disputed(api)
    _sign_in(api, owner)

    page = api.c.get("/admin/disputes").text
    assert f"#{order['id']}" in page and "χαλασμένα" in page

    r = api.c.post(f"/admin/disputes/{order['id']}/resolve", data={"mode": "percent", "percent": "30"},
                   follow_redirects=False)
    assert r.status_code == 303 and "done=" in r.headers["location"]

    with engine.begin() as c:
        status, refund, subtotal = c.execute(
            text("SELECT status, refund_amount, subtotal_amount FROM orders WHERE id=:o"), {"o": order["id"]}
        ).one()
    assert status == "COMPLETED"
    assert refund == (subtotal * Decimal("0.3")).quantize(Decimal("0.01"))

    mine = next(o for o in api.c.get("/buyers/me/orders", headers=api.h(buyer)).json() if o["id"] == order["id"])
    assert Decimal(mine["refund_amount"]) == refund

    # Already settled: a second decision is refused.
    r = api.c.post(f"/admin/disputes/{order['id']}/resolve", data={"mode": "full"}, follow_redirects=False)
    assert "error=" in r.headers["location"]
    api.c.cookies.clear()


def test_full_refund_returns_everything_paid(api, monkeypatch):
    owner = api.user("owner")
    monkeypatch.setenv("ADMIN_EMAILS", owner["email"])
    api.c.cookies.clear()
    _buyer, order = _disputed(api)
    _sign_in(api, owner)
    api.c.post(f"/admin/disputes/{order['id']}/resolve", data={"mode": "full"}, follow_redirects=False)
    with engine.begin() as c:
        refund, total = c.execute(
            text("SELECT refund_amount, total_amount FROM orders WHERE id=:o"), {"o": order["id"]}
        ).one()
    assert refund == total
    api.c.cookies.clear()
