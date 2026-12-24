"""Complaints page (commit 7): the platform owner settles disputed orders.

Decided 24/12:
- Only the platform owner gets in: the email of their app account must be in ADMIN_EMAILS
  (.env, comma separated). Nobody else, whatever their role in the app.
- A DISPUTED order holds its money (it never completes by itself). The owner looks at the
  buyer's report and photo and chooses a full refund or a percentage of the products.
  The refund goes to the buyer, the rest to the seller, and the order closes.

Money: a full refund returns everything the buyer paid (products and freight). A percentage is
of the products only: the freight was used. Until the payment provider is chosen (end of phase 1)
the amounts are recorded and shown, not moved.

Security is the courier pages' (app/courier.py): a signed HttpOnly cookie with its own key,
Origin check on posts, and sign-in lockout after repeated wrong passwords.
"""

import base64
import os
import time
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from urllib.parse import quote

from fastapi import APIRouter, Depends, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from jose import JWTError, jwt
from loguru import logger
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import ALGORITHM, SECRET_KEY, verify_password
from app.courier import (
    _e,
    _locked_seconds_left,
    _page,
    _product,
    _recent_failures,
    _same_origin,
    _wait_message,
)
from app.db import get_db
from app.models import Farm, HarvestBatch, Order, OrderStatus, Shipment, User
from app.push import notify_farmers_of_orders

router = APIRouter(include_in_schema=False)

SESSION_COOKIE = "admin_session"
SESSION_HOURS = 12
ADMIN_SECRET = f"{SECRET_KEY}|admin-session"
CENT = Decimal("0.01")


def admin_emails() -> set[str]:
    return {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}


def is_admin(user: User | None) -> bool:
    return bool(user and user.email.lower() in admin_emails())


def refund_for(order: Order, percent: Decimal | None) -> Decimal:
    """None = full refund (everything paid); otherwise a percentage of the products."""
    if percent is None:
        return order.total_amount
    return (order.subtotal_amount * percent / 100).quantize(CENT, rounding=ROUND_HALF_UP)


def resolve_dispute(db: Session, order_id: int, percent: Decimal | None) -> list[tuple[int, str, str, dict]]:
    """Close a disputed order with its refund; returns the push messages to send."""
    order = db.execute(select(Order).where(Order.id == order_id).with_for_update()).scalar_one_or_none()
    if not order or order.status != OrderStatus.DISPUTED:
        raise ValueError("Η παραγγελία δεν είναι σε διαφωνία.")
    if percent is not None and not (0 <= percent <= 100):
        raise ValueError("Το ποσοστό είναι από 0 έως 100.")

    refund = refund_for(order, percent)
    order.refund_amount = refund
    order.resolved_at = datetime.now(timezone.utc)
    order.status = OrderStatus.COMPLETED
    seller_gets = max(Decimal("0"), order.subtotal_amount - refund) if percent is not None else Decimal("0")

    batch = db.get(HarvestBatch, order.batch_id)
    data = {"type": "dispute_resolved", "order_id": order.id}
    messages = [(
        order.buyer_id,
        "Το πρόβλημα λύθηκε",
        f"Παραγγελία #{order.id}: σου επιστρέφονται {refund:.2f} €.",
        data,
    )]
    if batch and batch.farmer_id:
        messages.append((
            batch.farmer_id,
            "Το πρόβλημα λύθηκε",
            f"Παραγγελία #{order.id}: παίρνεις {seller_gets:.2f} € για τα προϊόντα.",
            data,
        ))
    db.commit()
    logger.info("Dispute on order {} settled: refund {}", order.id, refund)
    return messages


# ---------------------------------------------------------------- session

def _issue_session(response: Response, request: Request, user: User) -> None:
    token = jwt.encode(
        {"sub": str(user.id), "typ": "admin", "exp": datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)},
        ADMIN_SECRET,
        algorithm=ALGORITHM,
    )
    secure = request.url.scheme == "https" or os.getenv("COURIER_COOKIE_SECURE") == "1"
    response.set_cookie(
        SESSION_COOKIE, token, max_age=SESSION_HOURS * 3600, httponly=True, secure=secure, samesite="lax", path="/admin"
    )


def _current_admin(request: Request, db: Session) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        payload = jwt.decode(token, ADMIN_SECRET, algorithms=[ALGORITHM])
        if payload.get("typ") != "admin":
            return None
        user = db.get(User, int(payload["sub"]))
    except (JWTError, KeyError, ValueError):
        return None
    # Taking the email out of ADMIN_EMAILS ends access at once.
    return user if is_admin(user) else None


def _admin_page(title: str, body: str, signed_in: bool = True, status_code: int = 200) -> HTMLResponse:
    top = (
        '<form method="post" action="/admin/logout" style="text-align:right;margin:0 0 8px">'
        '<button class="link" style="color:#2f7d32">Αποσύνδεση</button></form>'
        if signed_in else ""
    )
    return _page(title, top + body, status_code=status_code)


def _login_form(error: str | None = None, email: str = "") -> str:
    error_html = f'<div class="error">{_e(error)}</div>' if error else ""
    return f"""<h1>Παράπονα</h1>{error_html}
<form method="post" action="/admin/login" class="card">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="username" value="{_e(email)}" required>
  <label for="password">Κωδικός</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required>
  <button class="btn">Σύνδεση</button>
</form>"""


@router.get("/admin/login", response_class=HTMLResponse)
def login_page(request: Request, db: Session = Depends(get_db)):
    if _current_admin(request, db):
        return RedirectResponse("/admin/disputes", status_code=303)
    return _admin_page("Παράπονα", _login_form(), signed_in=False)


@router.post("/admin/login", response_class=HTMLResponse)
def login(request: Request, email: str = Form(...), password: str = Form(...), db: Session = Depends(get_db)):
    if not _same_origin(request):
        return _admin_page("Σφάλμα", "<h1>Μη έγκυρο αίτημα</h1>", signed_in=False, status_code=403)

    key = email.strip().lower()
    failures = _recent_failures(f"admin:{key}")
    wait = _locked_seconds_left(failures)
    if wait:
        return _admin_page("Παράπονα", _login_form(_wait_message(wait), email), signed_in=False, status_code=429)

    user = db.execute(select(User).where(User.email == key)).scalar_one_or_none()
    if not is_admin(user) or not verify_password(password, user.password_hash):
        failures.append(time.monotonic())
        logger.warning("Failed admin sign-in for {}", key)
        wait = _locked_seconds_left(failures)
        error = _wait_message(wait) if wait else "Λάθος email ή κωδικός."
        return _admin_page("Παράπονα", _login_form(error, email), signed_in=False, status_code=429 if wait else 401)

    failures.clear()
    response = RedirectResponse("/admin/disputes", status_code=303)
    _issue_session(response, request, user)
    logger.info("Admin {} signed in", user.id)
    return response


@router.post("/admin/logout")
def logout(request: Request):
    response = RedirectResponse("/admin/login", status_code=303)
    if _same_origin(request):
        response.delete_cookie(SESSION_COOKIE, path="/admin")
    return response


# ---------------------------------------------------------------- disputes

def _photo_html(shipment: Shipment) -> str:
    if not shipment.dispute_photo_key:
        return "<p class='muted'>Δεν ανέβηκε φωτογραφία.</p>"
    try:
        from app.main import PROBLEM_PHOTO_BUCKET, _get_avatar_s3_client

        obj = _get_avatar_s3_client().get_object(Bucket=PROBLEM_PHOTO_BUCKET, Key=shipment.dispute_photo_key)
        data = base64.b64encode(obj["Body"].read()).decode("ascii")
    except Exception as error:  # storage down or photo gone: the page still works
        logger.warning("Dispute photo for shipment {} not loaded: {}", shipment.id, error)
        return "<p class='muted'>Η φωτογραφία δεν φορτώθηκε.</p>"
    return f'<img alt="Φωτογραφία προβλήματος" style="width:100%;border-radius:12px" src="data:image/jpeg;base64,{data}">'


def _dispute_card(order: Order, shipment: Shipment, batch: HarvestBatch, farm: Farm, buyer: User, farmer: User) -> str:
    return f"""
<div class="card">
  <div class="row"><div class="title">#{order.id} · {_e(_product(batch, order))}</div>
    <span class="badge pending">Σε διαφωνία</span></div>
  <div class="muted">Αγοραστής: {_e(buyer.full_name)} · {_e(buyer.phone or buyer.email)}</div>
  <div class="muted">Πωλητής: {_e(farm.name)} ({_e(farmer.full_name)}) · {_e(farmer.phone or farmer.email)}</div>
  <div class="muted">Προϊόντα {order.subtotal_amount:.2f} € · μεταφορικά {order.shipping_amount:.2f} € · σύνολο {order.total_amount:.2f} €</div>
  <div class="recipient"><strong>Το πρόβλημα:</strong> {_e(shipment.dispute_reason)}</div>
  {_photo_html(shipment)}
  <form method="post" action="/admin/disputes/{order.id}/resolve">
    <input type="hidden" name="mode" value="full">
    <button class="btn">Πλήρης επιστροφή ({order.total_amount:.2f} €)</button>
  </form>
  <form method="post" action="/admin/disputes/{order.id}/resolve">
    <input type="hidden" name="mode" value="percent">
    <label for="p{order.id}">Επιστροφή ποσοστού των προϊόντων (%)</label>
    <input id="p{order.id}" name="percent" type="number" min="0" max="100" step="1" inputmode="numeric" required>
    <button class="btn secondary">Επιστροφή ποσοστού</button>
  </form>
</div>"""


@router.get("/admin", response_class=HTMLResponse)
@router.get("/admin/disputes", response_class=HTMLResponse)
def disputes(request: Request, done: int | None = None, error: str | None = None, db: Session = Depends(get_db)):
    if not _current_admin(request, db):
        return RedirectResponse("/admin/login", status_code=303)

    rows = db.execute(
        select(Order, Shipment, HarvestBatch, Farm)
        .join(Shipment, Shipment.order_id == Order.id)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .where(Order.status == OrderStatus.DISPUTED)
        .order_by(Order.created_at)
    ).all()

    notice = f'<div class="notice">Η παραγγελία #{int(done)} έκλεισε.</div>' if done else ""
    error_html = f'<div class="error">{_e(error)}</div>' if error else ""
    cards = "".join(
        _dispute_card(order, shipment, batch, farm, db.get(User, order.buyer_id), db.get(User, farm.owner_id))
        for order, shipment, batch, farm in rows
    ) or "<div class='card muted'>Δεν υπάρχουν παράπονα.</div>"
    return _admin_page("Παράπονα", f"<h1>Παράπονα ({len(rows)})</h1>{notice}{error_html}{cards}")


@router.post("/admin/disputes/{order_id}/resolve")
def resolve(
    order_id: int,
    request: Request,
    mode: str = Form(...),
    percent: str = Form(""),
    db: Session = Depends(get_db),
):
    if not _same_origin(request) or not _current_admin(request, db):
        return RedirectResponse("/admin/login", status_code=303)
    try:
        value = None if mode == "full" else Decimal(percent)
        messages = resolve_dispute(db, order_id, value)
    except (InvalidOperation, ValueError) as error:
        db.rollback()
        text = str(error) if isinstance(error, ValueError) else "Γράψε ποσοστό από 0 έως 100."
        return RedirectResponse(f"/admin/disputes?error={quote(text)}", status_code=303)
    notify_farmers_of_orders(messages)
    return RedirectResponse(f"/admin/disputes?done={order_id}", status_code=303)
