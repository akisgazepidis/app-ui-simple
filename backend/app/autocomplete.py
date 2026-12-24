"""Orders complete by themselves a few days after delivery.

Normally the buyer scans the courier's QR and the order completes. When the
courier marks a parcel delivered without that scan (the buyer forgot, could
not, or would not), the buyer has AUTO_COMPLETE_DAYS to scan or report a
problem; after that the order completes on its own, so the farmer is not
left waiting for money for goods they delivered. A reported problem stops it.
"""

import asyncio
import os
from datetime import datetime, timedelta, timezone

from loguru import logger
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Order, OrderStatus, Shipment, ShipmentStatus

AUTO_COMPLETE_DAYS = int(os.getenv("AUTO_COMPLETE_DAYS", "3"))
CHECK_EVERY_SECONDS = 15 * 60


def auto_complete_at(shipment: Shipment | None, order: Order) -> datetime | None:
    """When this order completes by itself, if it is waiting to."""
    if (
        shipment is None
        or shipment.status != ShipmentStatus.DELIVERED
        or shipment.delivered_at is None
        or order.status != OrderStatus.DELIVERED
    ):
        return None
    return shipment.delivered_at + timedelta(days=AUTO_COMPLETE_DAYS)


def complete_overdue(db: Session, now: datetime | None = None) -> list[int]:
    """Completes the orders whose time is up. Returns their ids."""
    now = now or datetime.now(timezone.utc)
    rows = db.execute(
        select(Shipment, Order)
        .join(Order, Order.id == Shipment.order_id)
        .where(
            Shipment.status == ShipmentStatus.DELIVERED,
            Shipment.delivered_at <= now - timedelta(days=AUTO_COMPLETE_DAYS),
            Order.status == OrderStatus.DELIVERED,
        )
        .order_by(Shipment.id)
        .with_for_update(skip_locked=True)
    ).all()
    for shipment, order in rows:
        shipment.status = ShipmentStatus.ACCEPTED
        order.status = OrderStatus.COMPLETED
    db.commit()
    return [order.id for _shipment, order in rows]


def _run_once() -> None:
    from app.dropoff import cancel_overdue
    from app.push import notify_farmers_of_orders

    with SessionLocal() as db:
        done = complete_overdue(db)
        cancelled = cancel_overdue(db)
    if done:
        logger.info("Completed by themselves (no scan, no problem reported): orders {}", done)
    if cancelled:
        logger.info("Cancelled, not handed to the courier by 11:00: {} message(s)", len(cancelled))
        notify_farmers_of_orders(cancelled)


async def run_auto_complete_forever() -> None:
    while True:
        try:
            await asyncio.to_thread(_run_once)
        except Exception as error:
            logger.warning("Auto-completion failed: {}", error)
        await asyncio.sleep(CHECK_EVERY_SECONDS)
