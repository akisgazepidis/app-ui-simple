"""Weighing at pickup (plan 24/12, commit 5).

The courier taps «Το βάρος συμφωνεί» or enters the kilos they weighed, per order in the parcel.
- Up to `weight_tolerance_pct` (1%) less or more: nothing changes.
- More beyond that: the courier takes the extra kilos out and hands them back to the seller,
  who is told; the order does not change.
- Less beyond that: the order drops to the weighed kilos; its subtotal, the freight of its
  collection centre in the same checkout and the totals are worked out again, and buyer and
  seller are told. The missing kilos do not return to stock: they were never brought.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.geo import get_float_setting
from app.models import DeliveryArea, Farm, HarvestBatch, Order, OrderStatus
from app.shipping import tiered_freight

TWO_PLACES = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def tolerance(db: Session) -> Decimal:
    return Decimal(str(get_float_setting(db, "weight_tolerance_pct", 1.0))) / Decimal("100")


@dataclass
class Reduction:
    order: Order
    ordered_kg: Decimal
    weighed_kg: Decimal
    old_total: Decimal


def _hub_of(db: Session, order: Order) -> int | None:
    batch = db.get(HarvestBatch, order.batch_id)
    farm = db.get(Farm, batch.farm_id) if batch else None
    return farm.hub_id if farm else None


def _zone(db: Session, area: DeliveryArea, hub_id: int | None) -> str | None:
    """The freight zone of the delivery area as served from this collection centre."""
    if hub_id is None or area.hub_id == hub_id:
        return area.distance_zone
    same = db.execute(
        select(DeliveryArea).where(DeliveryArea.hub_id == hub_id, DeliveryArea.name == area.name)
    ).scalar_one_or_none()
    return same.distance_zone if same else None


def _refreight(db: Session, order: Order) -> None:
    """Work out again the freight of the order's collection centre within its checkout.
    Orders of one checkout share buyer, creation time and delivery area; the centre's freight
    sits on one of them (see place_orders in main.py)."""
    if order.delivery_area_id is None:
        return  # old flat fee: per parcel, not per kilo
    area = db.get(DeliveryArea, order.delivery_area_id)
    hub_id = _hub_of(db, order)
    zone = _zone(db, area, hub_id) if area else None
    if zone is None:
        return
    group = [
        o for o in db.execute(
            select(Order).where(
                Order.buyer_id == order.buyer_id,
                Order.created_at == order.created_at,
                Order.delivery_area_id == order.delivery_area_id,
                Order.status != OrderStatus.CANCELLED,
            ).order_by(Order.id)
        ).scalars()
        if _hub_of(db, o) == hub_id
    ]
    kg = sum((o.quantity_kg for o in group), Decimal("0"))
    carrier = next((o for o in group if o.shipping_amount > 0), group[0])
    carrier.shipping_amount = _money(tiered_freight(db, zone, kg))
    carrier.total_amount = _money(carrier.subtotal_amount + carrier.commission_amount + carrier.shipping_amount)


def excess(db: Session, order: Order, weighed_kg: Decimal) -> Decimal | None:
    """The kilos to hand back to the seller, when the weighing is above the order beyond the tolerance."""
    if weighed_kg > order.quantity_kg * (Decimal("1") + tolerance(db)):
        return _money(weighed_kg - order.quantity_kg)
    return None


def apply_weight(db: Session, order: Order, weighed_kg: Decimal) -> Reduction | None:
    """Record the weighed kilos of one order; lower it when it is short beyond the tolerance."""
    ordered = order.quantity_kg
    if weighed_kg >= ordered * (Decimal("1") - tolerance(db)):
        return None
    old_total = order.total_amount
    order.ordered_quantity_kg = order.ordered_quantity_kg or ordered
    order.quantity_kg = _money(weighed_kg)
    order.subtotal_amount = _money(order.quantity_kg * order.unit_price_per_kg)
    order.total_amount = _money(order.subtotal_amount + order.commission_amount + order.shipping_amount)
    db.flush()
    _refreight(db, order)
    return Reduction(order=order, ordered_kg=ordered, weighed_kg=order.quantity_kg, old_total=old_total)


def _kg(value: Decimal) -> str:
    return str(int(value)) if value == value.to_integral_value() else f"{value:.2f}"


def reduction_messages(db: Session, reductions: list[Reduction]) -> list[tuple[int, str, str, dict]]:
    """(user id, title, body, data) for the buyer and the seller of each lowered order."""
    messages = []
    for r in reductions:
        batch = db.get(HarvestBatch, r.order.batch_id)
        body = (
            f"{batch.product_name}: ζυγίστηκαν {_kg(r.weighed_kg)} kg αντί για {_kg(r.ordered_kg)} kg. "
            f"Η παραγγελία μειώθηκε· νέο σύνολο €{r.order.total_amount:.2f}."
        )
        data = {"type": "order_weighed", "order_id": r.order.id}
        messages.append((r.order.buyer_id, "Αλλαγή μετά τη ζύγιση", body, data))
        if batch.farmer_id is not None:
            messages.append((batch.farmer_id, "Αλλαγή μετά τη ζύγιση", body, data))
    return messages


def return_messages(db: Session, returns: list[tuple[Order, Decimal, Decimal]]) -> list[tuple[int, str, str, dict]]:
    """(user id, title, body, data) for the seller of each order whose extra kilos were handed back."""
    messages = []
    for order, weighed, returned in returns:
        batch = db.get(HarvestBatch, order.batch_id)
        if batch.farmer_id is None:
            continue
        body = (
            f"{batch.product_name}: ζυγίστηκαν {_kg(weighed)} kg αντί για {_kg(order.quantity_kg)} kg. "
            f"Ο μεταφορέας σού επέστρεψε τα {_kg(returned)} kg που περίσσευαν."
        )
        messages.append((batch.farmer_id, "Επιστροφή κιλών στη ζύγιση", body,
                         {"type": "order_weighed", "order_id": order.id}))
    return messages
