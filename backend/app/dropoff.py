"""Decision 24/12 (phase 1): the seller takes each order to the courier of the farm's area by
11:00 (Greek time) the day after the purchase. An order not handed over by then is cancelled at
no charge: its kilos go back to the harvest, the freight of the checkout is worked out again for
the orders left, and buyer and seller are told."""

from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BatchStatus, HarvestBatch, Order, OrderStatus, Shipment, ShipmentStatus
from app.weighing import refreight

ATHENS = ZoneInfo("Europe/Athens")
DROPOFF_HOUR = 11
WEEKDAYS = ["Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο", "Κυριακή"]


def dropoff_deadline(created_at: datetime) -> datetime:
    """11:00 Greek time on the day after the purchase."""
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    next_day = created_at.astimezone(ATHENS).date() + timedelta(days=1)
    return datetime.combine(next_day, time(DROPOFF_HOUR), ATHENS)


def deadline_text(deadline: datetime) -> str:
    """e.g. «Πέμπτη 25/12 στις 11:00»."""
    local = deadline.astimezone(ATHENS)
    return f"{WEEKDAYS[local.weekday()]} {local.day}/{local.month} στις {local:%H:%M}"


def pending_deadline(shipment: Shipment | None, order: Order) -> datetime | None:
    """The hand-over deadline while the order still waits for the seller to bring it."""
    if shipment is None or shipment.status != ShipmentStatus.PENDING_DROPOFF:
        return None
    if order.status != OrderStatus.ESCROW_LOCKED or order.created_at is None:
        return None
    return dropoff_deadline(order.created_at)


def _kg(value: Decimal) -> str:
    return str(int(value)) if value == value.to_integral_value() else f"{value:.2f}"


def cancel_overdue(db: Session, now: datetime | None = None) -> list[tuple[int, str, str, dict]]:
    """Cancel the orders not handed over in time. Returns the messages to send:
    (user id, title, body, data) for the buyer and the seller of each."""
    now = now or datetime.now(timezone.utc)
    rows = db.execute(
        select(Shipment, Order, HarvestBatch)
        .join(Order, Order.id == Shipment.order_id)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .where(
            Shipment.status == ShipmentStatus.PENDING_DROPOFF,
            Order.status == OrderStatus.ESCROW_LOCKED,
            # The deadline is at least 11 hours after the purchase.
            Order.created_at <= now - timedelta(hours=DROPOFF_HOUR),
        )
        .order_by(Order.id)
        .with_for_update(skip_locked=True)
    ).all()
    overdue = [(s, o, b) for s, o, b in rows if dropoff_deadline(o.created_at) <= now]
    messages: list[tuple[int, str, str, dict]] = []
    for shipment, order, batch in overdue:
        shipment.status = ShipmentStatus.CANCELLED
        order.status = OrderStatus.CANCELLED
        batch.remaining_quantity_kg += order.quantity_kg
        if batch.status == BatchStatus.SOLD_OUT:
            batch.status = BatchStatus.OPEN
        what = f"{batch.product_name} {_kg(order.quantity_kg)} kg"
        data = {"type": "order_cancelled", "order_id": order.id}
        messages.append((order.buyer_id, "Ακύρωση παραγγελίας",
                         f"{what}: ο παραγωγός δεν την παρέδωσε στον μεταφορέα έως τις 11:00. "
                         f"Η παραγγελία ακυρώθηκε και δεν χρεώνεσαι.", data))
        if batch.farmer_id is not None:
            messages.append((batch.farmer_id, "Ακύρωση παραγγελίας",
                             f"{what}: δεν παραδόθηκε στον μεταφορέα έως τις 11:00 και ακυρώθηκε. "
                             f"Τα κιλά γύρισαν στη σοδειά σου.", data))
    db.flush()
    # The freight of each checkout is worked out again for the orders left in it.
    for _shipment, order, _batch in overdue:
        others = db.execute(
            select(Order).where(
                Order.buyer_id == order.buyer_id,
                Order.created_at == order.created_at,
                Order.status != OrderStatus.CANCELLED,
            )
        ).scalars().all()
        for other in others:
            refreight(db, other)
    db.commit()
    return messages
