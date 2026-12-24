"""Straight-line distance and numeric settings."""

from decimal import Decimal
from math import asin, cos, radians, sin, sqrt

from sqlalchemy.orm import Session

from app.models import AppSetting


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
