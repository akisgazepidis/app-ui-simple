"""The farmer's estimate is stored at 100%; buyers see and can reserve only a share of it (assumption: 80%)."""

from decimal import ROUND_DOWN, Decimal

from sqlalchemy.orm import Session

from app.geo import get_float_setting
from app.models import HarvestBatch

DEFAULT_VISIBLE_PCT = 100.0  # without the setting nothing is held back; the migration seeds 80


def visible_pct(db: Session) -> float:
    pct = get_float_setting(db, "estimate_visible_pct", DEFAULT_VISIBLE_PCT)
    return min(max(pct, 0.0), 100.0)


def buyable_kg(batch: HarvestBatch, pct: float) -> Decimal:
    if batch.sorting_closed_at is not None:  # after sorting the real kilos are known: whatever is left is for sale
        return batch.remaining_quantity_kg
    shown = (batch.total_quantity_kg * Decimal(str(pct)) / Decimal(100)).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
    sold = batch.total_quantity_kg - batch.remaining_quantity_kg
    return max(Decimal("0.00"), min(batch.remaining_quantity_kg, shown - sold))
