"""Straight-line distance and the pilot hub radius (working assumption: GPS plus manual correction)."""

from decimal import Decimal
from math import asin, cos, radians, sin, sqrt

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AppSetting, Hub

DEFAULT_RADIUS_KM = 30.0


def distance_km(lat1, lon1, lat2, lon2) -> float:
    la1, lo1, la2, lo2 = (radians(float(v)) for v in (lat1, lon1, lat2, lon2))
    a = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * asin(sqrt(a))


def get_float_setting(db: Session, key: str, default: float) -> float:
    row = db.get(AppSetting, key)
    try:
        return float(row.value) if row else default
    except ValueError:
        return default


def nearest_hub_within_radius(db: Session, latitude, longitude) -> Hub | None:
    """The closest active hub inside the radius from the settings, or None."""
    radius = get_float_setting(db, "farm_to_hub_radius_km", DEFAULT_RADIUS_KM)
    best, best_d = None, None
    for hub in db.execute(select(Hub).where(Hub.is_active.is_(True))).scalars():
        if hub.latitude is None or hub.longitude is None:
            continue
        d = distance_km(latitude, longitude, hub.latitude, hub.longitude)
        if d <= radius and (best_d is None or d < best_d):
            best, best_d = hub, d
    return best
