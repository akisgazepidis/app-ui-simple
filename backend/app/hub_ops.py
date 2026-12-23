"""Receiving, weighing and sorting at the collection centre (phase 1).

No separate role: a user linked to a hub (hubs.operator_user_id) works the hub's batches.
Closing a batch fixes what was really sorted: reservations are served in the order they were made;
if there are fewer kilos than reserved, the last ones are cut (or cancelled) and the buyer pays for the kilos
they get. Kilos left over after the reservations go back on sale at once (direct purchase, no reservation).
"""

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import BatchStatus, Farm, HarvestBatch, Hub, Order, OrderStatus, User
from app.auth import get_current_user

router = APIRouter()
ZERO = Decimal("0.00")


class Weighed(BaseModel):
    kg: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


def _money(v: Decimal) -> Decimal:
    return v.quantize(Decimal("0.01"))


def _my_batch(db: Session, user: User, batch_id: int) -> tuple[HarvestBatch, Farm]:
    row = db.execute(
        select(HarvestBatch, Farm, Hub)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .join(Hub, Hub.id == Farm.hub_id)
        .where(HarvestBatch.id == batch_id, Hub.operator_user_id == user.id)
        .with_for_update(of=HarvestBatch)
    ).first()
    if not row:
        raise HTTPException(404, "Batch not found at your collection centre")
    return row[0], row[1]


def _batch_view(db: Session, batch: HarvestBatch, farm: Farm) -> dict:
    orders = db.execute(select(Order).where(Order.batch_id == batch.id,
                                            Order.status != OrderStatus.CANCELLED)).scalars().all()
    return {
        "id": batch.id, "product_name": batch.product_name, "farm_name": farm.name,
        "grower_name": farm.grower_name, "harvest_date": batch.harvest_date,
        "quality_class": batch.quality_class, "size_label": batch.size_label,
        "declared_kg": batch.total_quantity_kg,
        "reserved_kg": sum((o.quantity_kg for o in orders), ZERO),
        "received_kg": batch.received_kg, "received_at": batch.received_at,
        "sorted_kg": batch.sorted_kg, "sorting_closed_at": batch.sorting_closed_at,
        "remaining_quantity_kg": batch.remaining_quantity_kg,
    }


@router.get("/hub/batches")
def hub_batches(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.execute(
        select(HarvestBatch, Farm).join(Farm, Farm.id == HarvestBatch.farm_id)
        .join(Hub, Hub.id == Farm.hub_id)
        .where(Hub.operator_user_id == user.id)
        .order_by(HarvestBatch.harvest_date.desc(), HarvestBatch.id.desc())
    ).all()
    return [_batch_view(db, b, f) for b, f in rows]


@router.post("/hub/batches/{batch_id}/receive")
def receive(batch_id: int, payload: Weighed, db: Session = Depends(get_db),
            user: User = Depends(get_current_user)):
    """The harvest arrived and was weighed. From now on the buyers' reservations can no longer be cancelled."""
    batch, farm = _my_batch(db, user, batch_id)
    if batch.sorting_closed_at is not None:
        raise HTTPException(400, "Sorting of this batch is already closed")
    batch.received_kg = payload.kg
    batch.received_at = batch.received_at or datetime.now(timezone.utc)
    db.commit()
    return _batch_view(db, batch, farm)


@router.post("/hub/batches/{batch_id}/close")
def close_sorting(batch_id: int, payload: Weighed, db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    """Sorting is done: payload.kg is what remains good. Fixes the orders and releases the leftover for sale."""
    batch, farm = _my_batch(db, user, batch_id)
    if batch.received_at is None:
        raise HTTPException(400, "Weigh the received harvest first")
    if batch.sorting_closed_at is not None:
        raise HTTPException(400, "Sorting of this batch is already closed")
    if batch.received_kg is not None and payload.kg > batch.received_kg:
        raise HTTPException(400, "Sorted kilos cannot exceed the received kilos")

    orders = db.execute(
        select(Order).where(Order.batch_id == batch.id, Order.status != OrderStatus.CANCELLED)
        .order_by(Order.created_at, Order.id).with_for_update()
    ).scalars().all()
    available = payload.kg
    for order in orders:  # direct purchases are not changed; they use their kilos first
        if not order.is_reservation:
            available = max(ZERO, available - order.quantity_kg)
    for order in orders:
        if not order.is_reservation:
            continue
        give = min(order.quantity_kg, available)
        available -= give
        if give < order.quantity_kg:
            if give == 0:
                order.status = OrderStatus.CANCELLED
            order.quantity_kg = give
            order.subtotal_amount = _money(give * order.unit_price_per_kg)
            order.total_amount = _money(order.subtotal_amount + order.commission_amount + order.shipping_amount)
    batch.sorted_kg = payload.kg
    batch.sorting_closed_at = datetime.now(timezone.utc)
    batch.remaining_quantity_kg = available
    batch.status = BatchStatus.OPEN if available > 0 else BatchStatus.SOLD_OUT
    db.commit()
    return _batch_view(db, batch, farm)
