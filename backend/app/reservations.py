"""Reservations (phase 1, working assumptions, off by default).

With app_settings.reservation_mode = 1 a purchase becomes a reservation: the kilos leave the batch at once
(never beyond the visible share) and the buyer may cancel until the harvest reaches the collection centre,
which is when the shipment leaves PENDING_DROPOFF. A cancellation gives the kilos back.
Automatic cancellation of reservations the farmer did not deliver is a separate setting, off until decided.
"""

from datetime import datetime, time, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.geo import get_float_setting
from app.models import BatchStatus, HarvestBatch, Order, OrderStatus, Shipment, ShipmentStatus

GREECE = ZoneInfo("Europe/Athens")


def reservation_mode(db: Session) -> bool:
    return get_float_setting(db, "reservation_mode", 0) == 1


def can_cancel(order: Order, shipment: Shipment | None, batch: HarvestBatch | None = None) -> bool:
    return (
        order.is_reservation
        and (batch is None or batch.received_at is None)
        and order.status == OrderStatus.ESCROW_LOCKED
        and (shipment is None or shipment.status == ShipmentStatus.PENDING_DROPOFF)
    )


def cancel_reservation(db: Session, order: Order) -> None:
    """Cancels the order and gives its kilos back to the batch. The caller commits."""
    batch = db.execute(select(HarvestBatch).where(HarvestBatch.id == order.batch_id).with_for_update()).scalar_one()
    batch.remaining_quantity_kg = min(batch.total_quantity_kg, batch.remaining_quantity_kg + order.quantity_kg)
    if batch.status == BatchStatus.SOLD_OUT and batch.remaining_quantity_kg > Decimal("0"):
        batch.status = BatchStatus.OPEN
    order.status = OrderStatus.CANCELLED


def cancel_overdue_reservations(db: Session, now: datetime | None = None) -> list[int]:
    """Only when reservation_auto_cancel = 1: cancels reservations still not dropped off after the deadline."""
    if get_float_setting(db, "reservation_auto_cancel", 0) != 1:
        return []
    now = now or datetime.now(timezone.utc)
    hour = int(get_float_setting(db, "reservation_deadline_hour", 11))
    rows = db.execute(
        select(Order, Shipment, HarvestBatch)
        .join(Shipment, Shipment.order_id == Order.id)
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .where(Order.is_reservation.is_(True), Order.status == OrderStatus.ESCROW_LOCKED,
               Shipment.status == ShipmentStatus.PENDING_DROPOFF, HarvestBatch.received_at.is_(None))
        .with_for_update(of=Order, skip_locked=True)
    ).all()
    done = []
    for order, shipment, batch in rows:
        deadline = datetime.combine(batch.harvest_date, time(hour), tzinfo=GREECE)
        if now >= deadline:
            cancel_reservation(db, order)
            done.append(order.id)
    db.commit()
    return done
