"""Tiered per-kg freight. All prices live in shipping_rates (assumptions until carriers quote)."""

from decimal import Decimal

from sqlalchemy.orm import Session

from app.geo import get_float_setting
from app.models import DeliveryArea, ShippingRate


def min_freight(db: Session) -> Decimal:
    """Lowest freight per collection centre (decision 24/12): a carrier stop costs about €15,
    so small orders pay at least this much."""
    return Decimal(str(get_float_setting(db, "min_freight_eur", 15.0))).quantize(Decimal("0.01"))


def tiered_freight(db: Session, zone: str, kg: Decimal) -> Decimal:
    """First `freight_break_kg` at the zone's first price, only the extra kg at the second,
    and never less than the minimum freight per collection centre."""
    rate = db.get(ShippingRate, zone)
    if rate is None:
        raise ValueError(f"No shipping rate for zone {zone}")
    brk = Decimal(str(get_float_setting(db, "freight_break_kg", 500.0)))
    first = min(kg, brk)
    extra = max(kg - brk, Decimal("0"))
    freight = (first * rate.first_kg_price + extra * rate.extra_kg_price).quantize(Decimal("0.01"))
    return max(freight, min_freight(db))


def get_area(db: Session, area_id: int) -> DeliveryArea | None:
    return db.get(DeliveryArea, area_id)
