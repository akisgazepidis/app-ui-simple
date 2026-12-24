"""Tiered per-kg freight. All prices live in shipping_rates (assumptions until carriers quote)."""

from decimal import Decimal

from sqlalchemy.orm import Session

from app.geo import distance_km, get_float_setting
from app.greece_areas import AREA_COORDS, landmass
from app.models import DeliveryArea, ShippingRate

# Straight line × this ≈ road distance in Greece (assumption until carriers quote per route).
ROAD_FACTOR = 1.4


def min_freight(db: Session) -> Decimal:
    """Lowest freight per pickup point (decision 24/12): a carrier stop costs about €15,
    so small orders pay at least this much."""
    return Decimal(str(get_float_setting(db, "min_freight_eur", 15.0))).quantize(Decimal("0.01"))


def tiered_freight(db: Session, zone: str, kg: Decimal) -> Decimal:
    """First `freight_break_kg` at the zone's first price, only the extra kg at the second,
    and never less than the minimum freight per pickup point."""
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


def road_km(origin_area: str, area: DeliveryArea) -> float | None:
    """Rough road kilometres from the seller's area (where their courier is) to the delivery area."""
    origin = AREA_COORDS.get((origin_area or "").strip())
    if origin is None or area.latitude is None or area.longitude is None:
        return None
    return distance_km(origin[0], origin[1], area.latitude, area.longitude) * ROAD_FACTOR


def delivery_zone(origin_area: str, area: DeliveryArea) -> str | None:
    """Zone A up to 200 km, B up to 500 km, C beyond, and C for any sea crossing (decision 24/12:
    the seller takes the order to the courier of their area, freight runs from there)."""
    km = road_km(origin_area, area)
    if km is None:
        return None
    if landmass(origin_area.strip()) != (area.landmass or "mainland"):
        return "C"
    return "A" if km <= 200 else "B" if km <= 500 else "C"
