"""Tiered per-kg freight. All prices live in shipping_rates (assumptions until carriers quote)."""

from decimal import Decimal

from sqlalchemy.orm import Session

from app.geo import get_float_setting
from app.models import DeliveryArea, ShippingRate


def tiered_freight(db: Session, zone: str, kg: Decimal) -> Decimal:
    """First `freight_break_kg` at the zone's first price, only the extra kg at the second."""
    rate = db.get(ShippingRate, zone)
    if rate is None:
        raise ValueError(f"No shipping rate for zone {zone}")
    brk = Decimal(str(get_float_setting(db, "freight_break_kg", 500.0)))
    first = min(kg, brk)
    extra = max(kg - brk, Decimal("0"))
    return (first * rate.first_kg_price + extra * rate.extra_kg_price).quantize(Decimal("0.01"))


def get_area(db: Session, area_id: int) -> DeliveryArea | None:
    return db.get(DeliveryArea, area_id)
