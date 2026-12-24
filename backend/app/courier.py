"""Courier web pages: couriers use a browser, never the app.

Flow:
- The farmer shows a QR (the pickup link /c/<pickup code>) from the app.
- The courier scans it with the phone camera. Signed in, they weigh the parcel and tap
  «Το βάρος συμφωνεί» or enter the weighed kilos per product (app/weighing.py); that assigns
  the parcel to them and puts the order in transit.
- /courier ("Οι μεταφορές μου") lists the courier's parcels with the
  recipient's details; each opens the delivery QR, which the buyer scans in
  the app to complete the order (see /deliveries/confirm in main.py).

Security:
- Courier accounts live in their own table, are created only by an admin
  (scripts/courier_admin.py) and cannot sign in to the app. Deactivating one
  ends their access at once.
- The session is an HttpOnly, SameSite=Lax cookie holding a token signed
  with a key of its own, so app tokens and courier tokens can't be swapped.
  POSTs from another site are refused (Origin check).
- Wrong passwords are limited per email: every 5 lock the account for a
  while, starting at 1 minute and doubling up to 15.
- Pickup and delivery codes are long random strings. The recipient's details
  and the delivery QR are shown only to the courier holding the parcel.
"""

import html
import os
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from io import BytesIO
from urllib.parse import quote, urlparse

import qrcode
import qrcode.image.svg
from fastapi import APIRouter, BackgroundTasks, Depends, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from jose import JWTError, jwt
from loguru import logger
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import ALGORITHM, SECRET_KEY, verify_password
from app.db import get_db
from app.autocomplete import AUTO_COMPLETE_DAYS
from app.models import Courier, Farm, HarvestBatch, Order, OrderStatus, Shipment, ShipmentStatus, User
from app.push import notify_farmers_of_orders
from app.weighing import apply_weight, excess, reduction_messages, return_messages, tolerance

router = APIRouter(include_in_schema=False)

DELIVERY_QR_PREFIX = "ROOT2TABLE-DELIVERY:"

SESSION_COOKIE = "courier_session"
SESSION_DAYS = 30
# A key of its own: an app token is never a valid courier session.
COURIER_SECRET = f"{SECRET_KEY}|courier-session"

FAILURES_PER_LOCK = 5
FIRST_LOCK_SECONDS = 60
MAX_LOCK_SECONDS = 15 * 60
FAILURE_MEMORY_SECONDS = 60 * 60
_login_failures: dict[str, deque[float]] = defaultdict(deque)

IN_TRANSIT = {ShipmentStatus.DROPPED_OFF, ShipmentStatus.OUT_FOR_DELIVERY, ShipmentStatus.DELIVERED}
CLOSED_ORDERS = {OrderStatus.CANCELLED, OrderStatus.DISPUTED}
SAFE_NEXT = re.compile(r"^/(courier|c/[A-Za-z0-9_-]{8,80})$")

SECURITY_HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": (
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:; "
        "form-action 'self'; base-uri 'none'"
    ),
}


# ---------------------------------------------------------------- helpers

def new_shipment_code() -> str:
    return secrets.token_urlsafe(24)


def pickup_url(request: Request, pickup_code: str) -> str:
    base = os.getenv("PUBLIC_API_BASE_URL") or str(request.base_url)
    return f"{base.rstrip('/')}/c/{pickup_code}"


def _e(value) -> str:
    return html.escape("" if value is None else str(value))


def _recent_failures(key: str) -> deque[float]:
    failures = _login_failures[key]
    cutoff = time.monotonic() - FAILURE_MEMORY_SECONDS
    while failures and failures[0] < cutoff:
        failures.popleft()
    return failures


def _locked_seconds_left(failures: deque[float]) -> int:
    rounds = len(failures) // FAILURES_PER_LOCK
    if rounds == 0:
        return 0
    lock = min(FIRST_LOCK_SECONDS * 2 ** (rounds - 1), MAX_LOCK_SECONDS)
    return max(0, int(failures[-1] + lock - time.monotonic() + 0.999))


def _wait_message(seconds: int) -> str:
    if seconds <= 90:
        return f"Πολλές λάθος προσπάθειες. Δοκίμασε ξανά σε {seconds} δευτερόλεπτα."
    return f"Πολλές λάθος προσπάθειες. Δοκίμασε ξανά σε {(seconds + 59) // 60} λεπτά."


def _safe_next(value: str | None) -> str:
    return value if value and SAFE_NEXT.match(value) else "/courier"


def _same_origin(request: Request) -> bool:
    """Refuse form posts sent from another site."""
    origin = request.headers.get("origin")
    if not origin or origin == "null":
        return True
    return urlparse(origin).netloc == request.headers.get("host")


def _qr_svg(data: str) -> str:
    image = qrcode.make(data, image_factory=qrcode.image.svg.SvgPathImage, box_size=12, border=2)
    buffer = BytesIO()
    image.save(buffer)
    svg = buffer.getvalue().decode("utf-8")
    return svg[svg.index("<svg"):]


# ---------------------------------------------------------------- session

def _issue_session(response: Response, request: Request, courier: Courier) -> None:
    token = jwt.encode(
        {
            "sub": str(courier.id),
            "typ": "courier",
            "exp": datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
        },
        COURIER_SECRET,
        algorithm=ALGORITHM,
    )
    secure = request.url.scheme == "https" or os.getenv("COURIER_COOKIE_SECURE") == "1"
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_DAYS * 24 * 3600,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )


def _current_courier(request: Request, db: Session) -> Courier | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        payload = jwt.decode(token, COURIER_SECRET, algorithms=[ALGORITHM])
        if payload.get("typ") != "courier":
            return None
        courier_id = int(payload["sub"])
    except (JWTError, KeyError, ValueError):
        return None
    return db.execute(
        select(Courier).where(Courier.id == courier_id, Courier.is_active.is_(True))
    ).scalar_one_or_none()


# ---------------------------------------------------------------- page parts

def _page(title: str, body: str, courier: Courier | None = None, status_code: int = 200) -> HTMLResponse:
    top = ""
    if courier:
        top = """
<header>
  <a href="/courier" class="brand">🚚 Οι μεταφορές μου</a>
  <form method="post" action="/courier/logout"><button class="link">Αποσύνδεση</button></form>
</header>"""
    document = f"""<!DOCTYPE html>
<html lang="el">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Μεταφορές">
<meta name="theme-color" content="#2f7d32">
<title>{_e(title)}</title>
<style>
  * {{ box-sizing: border-box; }}
  body {{ margin: 0; font-family: -apple-system, system-ui, sans-serif; background: #f3f7ee; color: #1f2a1c; }}
  header {{ position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center;
           padding: 14px 18px; padding-top: max(14px, env(safe-area-inset-top)); background: #2f7d32; z-index: 1; }}
  header form {{ margin: 0; }}
  .brand {{ color: #fff; font-weight: 700; font-size: 17px; text-decoration: none; }}
  .link {{ background: none; border: 0; color: #e7f5dc; font-size: 15px; padding: 4px; }}
  main {{ max-width: 460px; margin: 0 auto; padding: 20px 16px 48px; }}
  h1 {{ font-size: 22px; margin: 4px 0 16px; }}
  h2 {{ font-size: 16px; margin: 26px 0 10px; color: #4b5a45; }}
  .card {{ background: #fff; border-radius: 16px; padding: 16px; margin-bottom: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.05); }}
  .row {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 2px 0 6px; }}
  .title {{ font-size: 17px; font-weight: 700; }}
  .muted {{ color: #6b7280; font-size: 14px; }}
  .badge {{ flex-shrink: 0; display: inline-block; padding: 5px 11px; border-radius: 999px; font-weight: 700; font-size: 13px; }}
  .pending {{ background: #fef3c7; color: #b45309; }}
  .transit {{ background: #dbeafe; color: #1d4ed8; }}
  .done {{ background: #dcfce7; color: #15803d; }}
  .error {{ background: #fee2e2; color: #b91c1c; padding: 12px; border-radius: 12px; margin-bottom: 14px; }}
  .notice {{ background: #dcfce7; color: #166534; padding: 12px; border-radius: 12px; margin-bottom: 14px; }}
  .recipient {{ margin-top: 10px; padding-top: 10px; border-top: 1px solid #eef0ea; line-height: 1.5; }}
  .actions {{ display: flex; gap: 8px; margin-top: 12px; }}
  .btn {{ flex: 1; display: block; text-align: center; text-decoration: none; font-size: 15px; font-weight: 700;
         padding: 12px; border: 0; border-radius: 12px; background: #2f7d32; color: #fff; width: 100%; }}
  .btn.secondary {{ background: #e7f0df; color: #2f7d32; }}
  label {{ display: block; font-weight: 600; margin: 12px 0 6px; }}
  input {{ width: 100%; font-size: 17px; padding: 12px; border: 1px solid #d1d5db; border-radius: 12px; }}
  form .btn {{ margin-top: 16px; }}
  .qr {{ background: #fff; padding: 10px; border-radius: 12px; }}
  .qr svg {{ width: 100%; height: auto; display: block; }}
  p {{ line-height: 1.45; }}
</style>
</head>
<body>{top}<main>{body}</main></body>
</html>"""
    return HTMLResponse(document, status_code=status_code, headers=SECURITY_HEADERS)


def _stage(shipment: Shipment, order: Order) -> tuple[str, str]:
    if order.status == OrderStatus.CANCELLED:
        return "Ακυρώθηκε", "pending"
    if order.status == OrderStatus.DISPUTED:
        return "Σε διαφωνία", "pending"
    if shipment.status == ShipmentStatus.PENDING_DROPOFF:
        return "Προς παραλαβή", "pending"
    if shipment.status == ShipmentStatus.ACCEPTED:
        return "Ολοκληρώθηκε", "done"
    if shipment.status == ShipmentStatus.DELIVERED:
        return "Παραδόθηκε", "done"
    return "Σε μεταφορά", "transit"


def _product(batch: HarvestBatch, order: Order) -> str:
    variety = f" · {batch.variety}" if batch.variety else ""
    return f"{batch.product_name}{variety} — {float(order.quantity_kg):g} kg"


def _recipient(order: Order) -> str:
    if not order.delivery_address:
        return '<div class="recipient muted">Δεν δόθηκαν στοιχεία παράδοσης για αυτή την αγορά.</div>'
    place = ", ".join(p for p in [order.delivery_address, order.delivery_postal_code, order.delivery_city] if p)
    notes = f"<div class='muted'>📝 {_e(order.delivery_notes)}</div>" if order.delivery_notes else ""
    maps = "https://maps.google.com/?q=" + quote(place)
    phone = re.sub(r"[^0-9+]", "", order.delivery_phone or "")
    call = f'<a class="btn secondary" href="tel:{_e(phone)}">📞 Κλήση</a>' if phone else ""
    return f"""
<div class="recipient">
  <div><strong>{_e(order.delivery_name)}</strong></div>
  <div>{_e(place)}</div>
  <div class="muted">{_e(order.delivery_phone)}</div>
  {notes}
  <div class="actions">{call}<a class="btn secondary" href="{_e(maps)}" target="_blank" rel="noopener noreferrer">🗺️ Χάρτης</a></div>
</div>"""


def _parcel_stage(rows) -> tuple[str, str]:
    """The parcel's stage: its lots move together, so the first open one tells."""
    open_rows = [r for r in rows if r[1].status not in CLOSED_ORDERS]
    shipment, order = (open_rows or rows)[0][:2]
    return _stage(shipment, order)


def _products_html(rows) -> str:
    return "".join(f"<div class='title'>{_e(_product(batch, order))}</div>" for _s, order, batch, _f in rows)


def _expected_from(farm: Farm, farmer: User | None) -> str:
    """Who is bringing the order: the farm, its area, and how to reach the farmer."""
    phone = re.sub(r"[^0-9+]", "", (farmer.phone if farmer else "") or "")
    call = f'<div class="actions"><a class="btn secondary" href="tel:{_e(phone)}">📞 Κλήση παραγωγού</a></div>' if phone else ""
    who = f"<div class='muted'>{_e(farmer.full_name)}</div>" if farmer else ""
    place = ", ".join(p for p in [farm.municipality, farm.region] if p)
    return f"""
<div class="recipient">
  <div><strong>Από: {_e(farm.name)}</strong></div>
  {f"<div>{_e(place)}</div>" if place else ""}
  {who}
  {call}
</div>"""


def _summary(rows, with_recipient: bool) -> str:
    """One parcel: every lot in it, where from, and (for its courier) where to."""
    shipment, order, _batch, farm = rows[0]
    stage, css = _parcel_stage(rows)
    region = f" · {_e(farm.region)}" if farm.region else ""
    recipient = _recipient(order) if with_recipient else ""
    count = f"<div class='muted'>{len(rows)} προϊόντα στην ίδια αποστολή</div>" if len(rows) > 1 else ""
    return f"""
<div class="card">
  <div class="row"><span class="muted">Αποστολή {_e(shipment.tracking_token)}</span><span class="badge {css}">{_e(stage)}</span></div>
  {_products_html(rows)}
  {count}
  <div class="muted">Από: {_e(farm.name)}{region}</div>
  {recipient}
</div>"""


def _shipments_query():
    return (
        select(Shipment, Order, HarvestBatch, Farm)
        .join(Order, Order.id == Shipment.order_id)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .order_by(Shipment.id)
    )


def _load_by_pickup(db: Session, pickup_code: str, lock: bool = False):
    """Every shipment in the parcel with this pickup code (oldest first)."""
    query = _shipments_query().where(Shipment.pickup_code == pickup_code)
    if lock:
        query = query.with_for_update(of=[Shipment, Order])
    return db.execute(query).all()


def _may_pick_up(rows, courier: Courier) -> bool:
    """Orders go to the courier of the farm's area; unassigned ones to anyone."""
    return all(r[0].courier_id in (None, courier.id) for r in rows)


def _parcels(rows) -> list[list]:
    """Group shipment rows into parcels (same pickup code), keeping their order."""
    groups: dict[str, list] = {}
    for row in rows:
        groups.setdefault(row[0].pickup_code or f"#{row[0].id}", []).append(row)
    return list(groups.values())


def _not_found(courier: Courier | None = None) -> HTMLResponse:
    return _page(
        "Δεν βρέθηκε",
        "<h1>Δεν βρέθηκε</h1><div class='card'><p>Ο κωδικός δεν αντιστοιχεί σε κάποια αποστολή σου.</p>"
        "<a class='btn secondary' href='/courier'>Οι μεταφορές μου</a></div>",
        courier,
        status_code=404,
    )


def _login_form(next_path: str, error: str | None = None, email: str = "") -> str:
    error_html = f'<div class="error">{_e(error)}</div>' if error else ""
    return f"""
{error_html}
<form method="post" action="/courier/login" class="card">
  <input type="hidden" name="next" value="{_e(next_path)}">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="username" value="{_e(email)}" required>
  <label for="password">Κωδικός</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required>
  <button class="btn" type="submit">Σύνδεση</button>
</form>"""


# ---------------------------------------------------------------- sign in

@router.get("/courier/login", response_class=HTMLResponse)
def login_page(request: Request, next: str | None = None, db: Session = Depends(get_db)):
    if _current_courier(request, db):
        return RedirectResponse(_safe_next(next), status_code=303)
    body = "<h1>Σύνδεση διανομέα</h1>" + _login_form(_safe_next(next))
    return _page("Σύνδεση διανομέα", body)


@router.post("/courier/login", response_class=HTMLResponse)
def login(
    request: Request,
    email: str = Form(...),
    password: str = Form(...),
    next: str = Form("/courier"),
    db: Session = Depends(get_db),
):
    next_path = _safe_next(next)
    if not _same_origin(request):
        return _page("Σφάλμα", "<h1>Μη έγκυρο αίτημα</h1>", status_code=403)

    key = email.strip().lower()
    failures = _recent_failures(key)
    wait = _locked_seconds_left(failures)
    if wait:
        body = "<h1>Σύνδεση διανομέα</h1>" + _login_form(next_path, _wait_message(wait), email)
        return _page("Σύνδεση διανομέα", body, status_code=429)

    courier = db.execute(select(Courier).where(Courier.email == key)).scalar_one_or_none()
    if not courier or not courier.is_active or not verify_password(password, courier.password_hash):
        failures.append(time.monotonic())
        logger.warning("Failed courier sign-in for {}", key)
        wait = _locked_seconds_left(failures)
        error = _wait_message(wait) if wait else "Λάθος email ή κωδικός."
        body = "<h1>Σύνδεση διανομέα</h1>" + _login_form(next_path, error, email)
        return _page("Σύνδεση διανομέα", body, status_code=429 if wait else 401)

    failures.clear()
    response = RedirectResponse(next_path, status_code=303)
    _issue_session(response, request, courier)
    logger.info("Courier {} signed in", courier.id)
    return response


@router.post("/courier/logout")
def logout(request: Request):
    response = RedirectResponse("/courier/login", status_code=303)
    if _same_origin(request):
        response.delete_cookie(SESSION_COOKIE, path="/")
    return response


# ---------------------------------------------------------------- my deliveries

@router.get("/courier", response_class=HTMLResponse)
def my_deliveries(request: Request, db: Session = Depends(get_db)):
    courier = _current_courier(request, db)
    if not courier:
        return RedirectResponse("/courier/login", status_code=303)

    rows = db.execute(
        _shipments_query()
        .where(Shipment.courier_id == courier.id)
        .order_by(None)
        .order_by(Shipment.dropoff_scanned_at.desc().nulls_last(), Shipment.id.desc())
    ).all()
    parcels = _parcels(rows)

    def is_active(parcel) -> bool:
        return any(
            s.status in IN_TRANSIT and s.status != ShipmentStatus.DELIVERED and o.status not in CLOSED_ORDERS
            for s, o, _b, _f in parcel
        )

    def is_to_pick_up(parcel) -> bool:
        return any(
            s.status == ShipmentStatus.PENDING_DROPOFF and o.status not in CLOSED_ORDERS
            for s, o, _b, _f in parcel
        )

    to_pick_up = sorted((p for p in parcels if is_to_pick_up(p)), key=lambda p: p[0][0].id)
    active = [p for p in parcels if is_active(p)]
    done = sorted(
        (
            p for p in parcels
            if not is_active(p)
            and any(r[0].status in {ShipmentStatus.ACCEPTED, ShipmentStatus.DELIVERED} for r in p)
        ),
        key=lambda p: p[0][0].delivery_scanned_at or p[0][0].delivered_at or p[0][0].dropoff_scanned_at or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )[:20]

    active_html = "".join(
        f"""
<div class="card">
  {_products_html(parcel)}
  <div class="muted">Από: {_e(parcel[0][3].name)}</div>
  {_recipient(parcel[0][1])}
  <div class="actions"><a class="btn" href="/courier/shipments/{parcel[0][0].id}">QR παράδοσης</a></div>
</div>"""
        for parcel in active
    ) or "<div class='card muted'>Δεν έχεις αποστολές σε μεταφορά.</div>"

    farmers = {
        user.id: user
        for user in db.execute(
            select(User).where(User.id.in_({p[0][3].owner_id for p in to_pick_up} or {0}))
        ).scalars()
    }
    pickup_html = "".join(
        f"""
<div class="card">
  {_products_html(parcel)}
  {_expected_from(parcel[0][3], farmers.get(parcel[0][3].owner_id))}
</div>"""
        for parcel in to_pick_up
    ) or "<div class='card muted'>Δεν περιμένεις παραδόσεις από παραγωγούς αυτή τη στιγμή.</div>"

    def done_line(shipment: Shipment, order: Order) -> str:
        parts = [order.delivery_name or ""]
        when = shipment.delivery_scanned_at or shipment.delivered_at
        if when:
            parts.append(when.strftime("%-d/%-m/%Y"))
        return " · ".join(_e(p) for p in parts if p)

    done_html = "".join(
        f"""
<div class="card">
  <div class="row"><span class="muted">{done_line(parcel[0][0], parcel[0][1])}</span><span class="badge done">{_e(_parcel_stage(parcel)[0])}</span></div>
  {_products_html(parcel)}
</div>"""
        for parcel in done
    )

    first_name = courier.full_name.split()[0] if courier.full_name.strip() else ""
    area = f"<p class='muted'>Περιοχή: <strong>{_e(courier.region)}</strong></p>" if courier.region else ""
    point = f"<p class='muted'>Σημείο παραλαβής: {_e(courier.address)}</p>" if courier.address else ""
    body = f"""
<h1>Γεια σου, {_e(first_name)}</h1>
{area}
{point}
<p class="muted">Οι παραγωγοί φέρνουν τα προϊόντα στο σημείο σου. Όταν τα παραλάβεις, σάρωσε το QR του παραγωγού με την κάμερα του κινητού.</p>
<h2>Αναμένονται από παραγωγούς ({len(to_pick_up)})</h2>
{pickup_html}
<h2>Σε μεταφορά ({len(active)})</h2>
{active_html}
{('<h2>Ολοκληρωμένες</h2>' + done_html) if done_html else ''}"""
    return _page("Οι μεταφορές μου", body, courier)


@router.get("/courier/shipments/{shipment_id}", response_class=HTMLResponse)
def delivery_qr(shipment_id: int, request: Request, db: Session = Depends(get_db)):
    courier = _current_courier(request, db)
    if not courier:
        return RedirectResponse("/courier/login", status_code=303)

    first = db.execute(
        _shipments_query().where(Shipment.id == shipment_id, Shipment.courier_id == courier.id)
    ).first()
    if not first:
        return _not_found(courier)

    shipment = first[0]
    rows = db.execute(
        _shipments_query().where(
            Shipment.pickup_code == shipment.pickup_code, Shipment.courier_id == courier.id
        )
    ).all() if shipment.pickup_code else [first]

    in_transit = any(s.status in IN_TRANSIT and o.status not in CLOSED_ORDERS for s, o, _b, _f in rows)
    delivered = in_transit and all(
        s.status == ShipmentStatus.DELIVERED for s, o, _b, _f in rows if o.status not in CLOSED_ORDERS
    )
    if delivered:
        extra = f"""
<div class="notice">Σημείωσες την παράδοση χωρίς σάρωση. Η αγορά ολοκληρώνεται αυτόματα σε {AUTO_COMPLETE_DAYS} μέρες, εκτός αν ο παραλήπτης αναφέρει πρόβλημα.</div>
<div class="card">
  <p>Ο παραλήπτης μπορεί ακόμα να σαρώσει το QR για να ολοκληρωθεί αμέσως.</p>
  <div class="qr">{_qr_svg(DELIVERY_QR_PREFIX + shipment.delivery_code)}</div>
</div>"""
    elif in_transit:
        extra = f"""
<div class="card">
  <p>Δείξε αυτό το QR στον παραλήπτη. Το σαρώνει από την εφαρμογή και η αγορά ολοκληρώνεται.</p>
  <div class="qr">{_qr_svg(DELIVERY_QR_PREFIX + shipment.delivery_code)}</div>
</div>
<form method="post" action="/courier/shipments/{shipment.id}/delivered" class="card"
      onsubmit="return confirm('Παρέδωσες τα προϊόντα στον παραλήπτη χωρίς να σαρώσει το QR;');">
  <p class="muted">Ο παραλήπτης δεν μπορεί να σαρώσει; Σημείωσε ότι τα παρέδωσες. Η αγορά ολοκληρώνεται αυτόματα σε {AUTO_COMPLETE_DAYS} μέρες, εκτός αν αναφέρει πρόβλημα.</p>
  <button class="btn secondary" type="submit">Παραδόθηκε χωρίς σάρωση</button>
</form>"""
    elif any(s.status == ShipmentStatus.ACCEPTED for s, _o, _b, _f in rows):
        extra = "<div class='notice'>Ο παραλήπτης επιβεβαίωσε την παράδοση.</div>"
    elif any(s.status == ShipmentStatus.PENDING_DROPOFF and o.status not in CLOSED_ORDERS for s, o, _b, _f in rows):
        extra = (
            "<div class='card'><p>Ο παραγωγός δεν την έχει φέρει ακόμα. Σάρωσε το QR του "
            "παραγωγού όταν σου παραδώσει τα προϊόντα.</p></div>"
        )
    else:
        extra = "<div class='card'><p>Αυτή η αποστολή δεν μπορεί να παραδοθεί.</p></div>"

    body = f"<h1>QR παράδοσης</h1>{_summary(rows, with_recipient=True)}{extra}"
    return _page("QR παράδοσης", body, courier)


@router.post("/courier/shipments/{shipment_id}/delivered")
def mark_delivered(shipment_id: int, request: Request, db: Session = Depends(get_db)):
    """The courier handed the parcel over, but the buyer did not scan."""
    if not _same_origin(request):
        return _page("Σφάλμα", "<h1>Μη έγκυρο αίτημα</h1>", status_code=403)
    courier = _current_courier(request, db)
    if not courier:
        return RedirectResponse("/courier/login", status_code=303)

    first = db.execute(
        select(Shipment).where(Shipment.id == shipment_id, Shipment.courier_id == courier.id)
    ).scalar_one_or_none()
    if first is None:
        return _not_found(courier)

    rows = db.execute(
        select(Shipment, Order)
        .join(Order, Order.id == Shipment.order_id)
        .where(
            Shipment.courier_id == courier.id,
            (Shipment.pickup_code == first.pickup_code) if first.pickup_code else (Shipment.id == first.id),
        )
        .order_by(Shipment.id)
        .with_for_update()
    ).all()
    now = datetime.now(timezone.utc)
    marked = []
    for shipment, order in rows:
        if shipment.status in {ShipmentStatus.DROPPED_OFF, ShipmentStatus.OUT_FOR_DELIVERY} and order.status not in CLOSED_ORDERS:
            shipment.status = ShipmentStatus.DELIVERED
            shipment.delivered_at = now
            order.status = OrderStatus.DELIVERED
            marked.append(shipment.id)
    db.commit()
    if marked:
        logger.info("Courier {} delivered shipments {} without a scan", courier.id, marked)
    return RedirectResponse(f"/courier/shipments/{shipment_id}", status_code=303)


# ---------------------------------------------------------------- pickup

@router.get("/c/{pickup_code}", response_class=HTMLResponse)
def pickup_page(pickup_code: str, request: Request, db: Session = Depends(get_db)):
    courier = _current_courier(request, db)
    rows = _load_by_pickup(db, pickup_code)
    if not rows:
        return _not_found(courier)

    open_rows = [r for r in rows if r[1].status not in CLOSED_ORDERS]
    pending = [r for r in open_rows if r[0].status == ShipmentStatus.PENDING_DROPOFF]

    # Already picked up by this courier: straight to the delivery QR.
    if courier is not None and not pending and any(r[0].courier_id == courier.id for r in rows):
        mine = next(r for r in rows if r[0].courier_id == courier.id)
        return RedirectResponse(f"/courier/shipments/{mine[0].id}", status_code=303)

    if not open_rows:
        action = "<div class='card'><p>Αυτή η αποστολή δεν μπορεί να προχωρήσει.</p></div>"
    elif pending:
        if courier and not _may_pick_up(pending, courier):
            action = "<div class='card'><p>Αυτή η αποστολή έχει ανατεθεί σε άλλον διανομέα.</p></div>"
        elif courier:
            bad_kg = request.query_params.get("error") == "kg"
            action = _weigh_form(db, pending, error=WEIGHT_ERROR if bad_kg else None)
        else:
            action = "<p>Συνδέσου ως διανομέας για να καταχωρήσεις την παραλαβή.</p>" + _login_form(f"/c/{pickup_code}")
    elif all(r[0].status == ShipmentStatus.ACCEPTED for r in open_rows):
        action = "<div class='notice'>Η παράδοση έχει ολοκληρωθεί.</div>"
    else:
        action = "<div class='card'><p>Αυτή την αποστολή την έχει ήδη παραλάβει άλλος διανομέας.</p></div>"

    body = f"<h1>Παραλαβή αποστολής</h1>{_summary(rows, with_recipient=False)}{action}"
    return _page("Παραλαβή αποστολής", body, courier)


WEIGHT_ERROR = "Τα κιλά πρέπει να είναι θετικός αριθμός, π.χ. 98,5."


def _weigh_form(db: Session, pending, error: str | None = None) -> str:
    """Weigh, then confirm: one field per product, empty means the weight agrees."""
    pct = f"{tolerance(db) * 100:g}"
    fields = "".join(
        f"""
  <label for="kg_{order.id}">{_e(batch.product_name)}{f" · {_e(batch.variety)}" if batch.variety else ""}
    — παραγγελία {float(order.quantity_kg):g} kg</label>
  <input id="kg_{order.id}" name="kg_{order.id}" inputmode="decimal" placeholder="{float(order.quantity_kg):g}">"""
        for _s, order, batch, _f in pending
    )
    error_html = f'<div class="error">{_e(error)}</div>' if error else ""
    return f"""
<form method="post" class="card">
  <h2>Ζύγιση</h2>
  {error_html}
  <p>Ζύγισε και επιβεβαίωσε. Αν το βάρος διαφέρει, γράψε τα κιλά που ζύγισες· κενό σημαίνει ότι συμφωνεί.
  Έως {pct}% διαφορά δεν αλλάζει τίποτα. Λιγότερα μειώνουν την παραγγελία· περισσότερα τα βγάζεις
  και τα επιστρέφεις στον παραγωγό.</p>
  <button class="btn" type="submit" name="mode" value="agree">Το βάρος συμφωνεί — Παρέλαβα</button>
  {fields}
  <button class="btn secondary" type="submit" name="mode" value="weighed">Παρέλαβα με αυτά τα κιλά</button>
</form>"""


def _return_form(db: Session, overs) -> str:
    """Too many kilos: the courier takes the extra out, hands it back to the seller, then confirms."""
    lines = "".join(
        f"<li>Βγάλε <strong>{float(extra):g} kg</strong> από {_e(batch.product_name)}"
        f"{f' · {_e(batch.variety)}' if batch.variety else ''} (ζυγίστηκαν {float(kg):g} kg, "
        f"παραγγελία {float(order.quantity_kg):g} kg).</li>"
        for order, batch, kg, extra in overs
    )
    hidden = "".join(
        f'<input type="hidden" name="kg_{order.id}" value="{kg}">' for order, _b, kg, _x in overs
    )
    return f"""
<form method="post" class="card">
  <h2>Περισσεύουν κιλά</h2>
  <ul>{lines}</ul>
  <p>Δώσε τα κιλά που περισσεύουν πίσω στον παραγωγό. Η παραγγελία δεν αλλάζει.</p>
  {hidden}
  <button class="btn" type="submit" name="mode" value="removed">Τα επέστρεψα — Παρέλαβα</button>
</form>"""


def _parse_kg(raw: str) -> Decimal | None:
    """A weighed amount from the form, or None when the field was left empty."""
    text = (raw or "").strip().replace(",", ".")
    if not text:
        return None
    try:
        value = Decimal(text)
    except InvalidOperation:
        raise ValueError(text)
    if not value.is_finite() or value <= 0 or value > Decimal("100000"):
        raise ValueError(text)
    return value


@router.post("/c/{pickup_code}", response_class=HTMLResponse)
async def pickup(pickup_code: str, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    if not _same_origin(request):
        return _page("Σφάλμα", "<h1>Μη έγκυρο αίτημα</h1>", status_code=403)

    courier = _current_courier(request, db)
    if not courier:
        return RedirectResponse(f"/courier/login?next=/c/{quote(pickup_code)}", status_code=303)

    rows = _load_by_pickup(db, pickup_code, lock=True)
    if not rows:
        db.rollback()
        return _not_found(courier)

    # The whole parcel is handed over at once.
    picked = [
        (shipment, order)
        for shipment, order, _batch, _farm in rows
        if shipment.status == ShipmentStatus.PENDING_DROPOFF
        and order.status not in CLOSED_ORDERS
        and shipment.courier_id in (None, courier.id)
    ]
    if picked:
        form = await request.form()
        mode = form.get("mode")
        weighed: dict[int, Decimal | None] = {}
        if mode in ("weighed", "removed"):
            try:
                weighed = {order.id: _parse_kg(str(form.get(f"kg_{order.id}", ""))) for _s, order in picked}
            except ValueError:
                db.rollback()
                return RedirectResponse(f"/c/{quote(pickup_code)}?error=kg", status_code=303)
        extras = {
            order.id: extra for _s, order in picked
            if weighed.get(order.id) is not None and (extra := excess(db, order, weighed[order.id]))
        }
        if extras and mode != "removed":
            # First the extra kilos go back to the seller; then the courier confirms the pickup.
            batches = {order.id: batch for _s, order, batch, _f in rows}
            overs = [(order, batches[order.id], weighed[order.id], extras[order.id])
                     for _s, order in picked if order.id in extras]
            form_html = _return_form(db, overs)
            db.rollback()
            return _page("Παραλαβή αποστολής", f"<h1>Παραλαβή αποστολής</h1>{form_html}", courier)
        now = datetime.now(timezone.utc)
        reductions = []
        returns = []
        for shipment, order in picked:
            kg = weighed.get(order.id)
            shipment.pickup_weight_kg = kg if kg is not None else order.quantity_kg
            if order.id in extras:
                shipment.returned_kg = extras[order.id]
                returns.append((order, kg, extras[order.id]))
            elif kg is not None:
                reduction = apply_weight(db, order, kg)
                if reduction:
                    reductions.append(reduction)
            shipment.status = ShipmentStatus.DROPPED_OFF
            shipment.dropoff_scanned_at = now
            shipment.courier_id = courier.id
            if order.status == OrderStatus.ESCROW_LOCKED:
                order.status = OrderStatus.IN_TRANSIT
        messages = reduction_messages(db, reductions) + return_messages(db, returns)
        db.commit()
        logger.info("Courier {} picked up shipments {} (lowered orders {}, kilos returned {})", courier.id,
                    [s.id for s, _ in picked], [r.order.id for r in reductions],
                    {o.id: str(x) for o, _k, x in returns})
        if messages:
            background.add_task(notify_farmers_of_orders, messages)
    else:
        db.rollback()

    # Back to the page, which now shows what happened.
    return RedirectResponse(f"/c/{quote(pickup_code)}", status_code=303)
