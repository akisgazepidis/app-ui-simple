"""Harvest seasons and lot numbers ("Παρτίδα 1, 2, 3...") for harvests.

Each harvest gets a lot number per farm and product, counted within a
harvest season:

- Products with a clear season (seasonal ones, and those harvested once and
  sold from storage) use the months below. A season may run into the next
  year, e.g. olives October-February are season "2026-27". A harvest dated
  outside its season months belongs to the season that started before it.
- Products harvested all year (greenhouse vegetables, cultivated mushrooms,
  lemons...) and any product not listed: a new season starts when 60 days
  pass without a harvest of that product on that farm.

Numbers are stored when a harvest is created (or its product or date
changes), so a lot keeps its number for good.
"""

from datetime import date, timedelta

from sqlalchemy import func, select, true
from sqlalchemy.orm import Session

from app.models import HarvestBatch

SEASON_GAP = timedelta(days=60)

# Product -> (first month, last month) of its harvest. Approximate months
# for Greece. Products harvested all year are deliberately left out.
HARVEST_SEASONS: dict[str, tuple[int, int]] = {
    # Φρούτα
    "Ελιές": (10, 2),
    "Πορτοκάλια": (11, 5),
    "Φράουλες": (12, 6),
    "Μήλα": (8, 11),
    "Αχλάδια": (7, 10),
    "Ροδάκινα": (6, 9),
    "Κεράσια": (5, 7),
    "Σύκα": (7, 10),
    "Ρόδια": (9, 12),
    "Μανταρίνια": (10, 3),
    "Ακτινίδια": (10, 12),
    "Καρπούζια": (6, 9),
    "Πεπόνια": (6, 9),
    "Γκρέιπφρουτ": (11, 4),
    "Περγαμόντο": (11, 2),
    "Νεράντζια": (12, 3),
    "Κυδώνια": (9, 11),
    "Μούσμουλα": (4, 6),
    "Νεκταρίνια": (6, 9),
    "Βερίκοκα": (5, 7),
    "Βύσσινα": (6, 7),
    "Δαμάσκηνα": (7, 9),
    "Σταφύλια": (7, 10),
    "Βατόμουρα": (6, 9),
    "Μύρτιλα": (6, 8),
    "Κράνα": (8, 10),
    # Λαχανικά
    "Κρεμμύδια": (5, 8),
    "Σκόρδα": (5, 7),
    "Γλυκοπατάτες": (9, 11),
    "Πράσα": (10, 3),
    "Σελινόριζα": (10, 2),
    "Μπάμιες": (6, 10),
    "Λάχανο": (10, 3),
    "Κουνουπίδι": (10, 3),
    "Μπρόκολο": (10, 4),
    "Λαχανάκια Βρυξελλών": (10, 2),
    "Σέσκουλα": (11, 4),
    "Αντίδια": (11, 3),
    "Γλιστρίδα": (6, 9),
    "Καυκαλήθρες": (1, 4),
    "Μυρώνια": (1, 4),
    "Άγρια χόρτα": (11, 5),
    # Όσπρια
    "Φασόλια": (8, 10),
    "Ρεβίθια": (6, 8),
    "Φακές": (6, 8),
    "Λαθούρια": (6, 8),
    "Κουκιά": (3, 6),
    "Αρακάς": (3, 6),
    "Λούπινα": (6, 8),
    # Δημητριακά
    "Σιτάρι": (6, 7),
    "Κριθάρι": (5, 7),
    "Καλαμπόκι": (8, 10),
    "Ρύζι": (9, 10),
    "Βρώμη": (6, 7),
    "Σίκαλη": (6, 7),
    "Κεχρί": (8, 9),
    "Κινόα": (8, 10),
    "Φαγόπυρο": (8, 10),
    # Ελαιούχα και ξηροί καρποί
    "Ηλίανθος": (8, 9),
    "Σόγια": (9, 10),
    "Βαμβάκι": (9, 11),
    "Σουσάμι": (8, 9),
    "Λιναρόσπορος": (6, 7),
    "Καπνός": (7, 9),
    "Ζαχαρότευτλα": (9, 11),
    "Αμύγδαλα": (8, 9),
    "Καρύδια": (9, 10),
    "Φουντούκια": (8, 9),
    "Φιστίκια": (8, 9),
    "Κάστανα": (10, 11),
    "Κουκουνάρια": (11, 3),
    "Φυστίκια αράπικα": (9, 10),
    # Μπαχαρικά
    "Ρίγανη": (6, 8),
    "Θυμάρι": (5, 7),
    "Φασκόμηλο": (5, 7),
    "Βασιλικός": (5, 10),
    "Κρόκος Κοζάνης": (10, 11),
    # Φαρμακευτικά
    "Χαμομήλι": (4, 6),
    "Λεβάντα": (6, 7),
    "Μελισσόχορτο": (5, 8),
    "Τσάι του βουνού": (6, 8),
    "Λουίζα": (6, 9),
    # Μανιτάρια
    "Μανιτάρια βασιλικά": (6, 10),
}


def season_for(product_name: str, harvest_date: date) -> tuple[str, str] | None:
    """(key, label) of the fixed season, or None for products without one."""
    months = HARVEST_SEASONS.get(product_name.strip())
    if not months:
        return None
    start, end = months
    if start <= end:
        # Within one year: an early or late harvest still counts with its year.
        return f"s{harvest_date.year}", str(harvest_date.year)
    # Runs into the next year: January-February olives belong to the season
    # that began the October before.
    start_year = harvest_date.year if harvest_date.month >= start else harvest_date.year - 1
    return f"s{start_year}", f"{start_year}-{(start_year + 1) % 100:02d}"


def assign_lot(db: Session, batch: HarvestBatch) -> None:
    """Set the season and lot number of a harvest (flushes nothing)."""
    product = batch.product_name.strip()
    same_product = (
        HarvestBatch.farm_id == batch.farm_id,
        HarvestBatch.product_name == product,
        HarvestBatch.id != batch.id if batch.id else true(),
    )

    fixed = season_for(product, batch.harvest_date)
    if fixed:
        batch.season_key, batch.season_label = fixed
    else:
        # All-year product: same season as the latest harvest before it,
        # unless that one is more than 60 days older.
        previous = db.execute(
            select(HarvestBatch.harvest_date, HarvestBatch.season_key)
            .where(*same_product, HarvestBatch.harvest_date <= batch.harvest_date)
            .order_by(HarvestBatch.harvest_date.desc(), HarvestBatch.id.desc())
            .limit(1)
        ).first()
        if previous and previous.season_key and batch.harvest_date - previous.harvest_date <= SEASON_GAP:
            batch.season_key = previous.season_key
        else:
            batch.season_key = f"g{batch.harvest_date.isoformat()}"
        batch.season_label = None

    highest = db.execute(
        select(func.max(HarvestBatch.lot_number)).where(
            *same_product, HarvestBatch.season_key == batch.season_key
        )
    ).scalar()
    batch.lot_number = (highest or 0) + 1
