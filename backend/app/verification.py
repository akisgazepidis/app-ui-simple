"""Farmer verification and the sales cap for unverified farmers.

Becoming a farmer needs no checks. A farmer who verifies (ΑΦΜ checked in
ΑΑΔΕ's registry: active, an agricultural ΚΑΔ, the name matches) gets a
"verified" badge. Unverified farmers can sell up to UNVERIFIED_SALES_LIMIT
euros in total (product value of their orders that are not cancelled); past
that, buyers cannot order from them until they verify.

When the registry's answer is not clear (no agricultural ΚΑΔ, another name,
e.g. a company) the request waits for the platform to check it by hand:
scripts/verification_admin.py.
"""

import json
import os
import unicodedata
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import aade
from app.auth import get_current_user
from app.db import get_db
from app.models import Farm, HarvestBatch, Order, OrderStatus, User
from app.schemas import VerificationRequest, VerificationResponse

router = APIRouter()

UNVERIFIED_SALES_LIMIT = Decimal(os.getenv("UNVERIFIED_SALES_LIMIT", "2000"))
VERIFIED = "VERIFIED"
PENDING_REVIEW = "PENDING_REVIEW"
UNVERIFIED = "UNVERIFIED"


def sales_total(db: Session, farmer_id: int) -> Decimal:
    """Product value of the farmer's orders, cancelled ones left out."""
    total = db.scalar(
        select(func.coalesce(func.sum(Order.subtotal_amount), 0))
        .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
        .join(Farm, Farm.id == HarvestBatch.farm_id)
        .where(Farm.owner_id == farmer_id, Order.status != OrderStatus.CANCELLED)
    )
    return Decimal(total or 0)


def _words(name: str) -> set[str]:
    """Upper-case words without accents, so «Γιώργος» matches ΑΑΔΕ's «ΓΙΩΡΓΟΣ»."""
    plain = "".join(
        ch for ch in unicodedata.normalize("NFD", name) if unicodedata.category(ch) != "Mn"
    )
    return {word for word in plain.upper().split() if len(word) > 1}


def names_match(user_name: str, registry_name: str) -> bool:
    """Every word of the user's name (first and last) is in the registered name
    (which for a person is «ΕΠΩΝΥΜΟ ΟΝΟΜΑ ΠΑΤΡΩΝΥΜΟ»)."""
    mine = _words(user_name)
    return bool(mine) and mine <= _words(registry_name)


def _response(db: Session, user: User) -> VerificationResponse:
    sold = sales_total(db, user.id)
    return VerificationResponse(
        status=user.verification_status,
        verified_at=user.verified_at,
        vat_number=user.vat_number,
        registered_name=user.verification_name,
        activities=json.loads(user.verification_kads) if user.verification_kads else [],
        note=user.verification_note,
        sales_total=sold,
        sales_limit=None if user.is_verified else UNVERIFIED_SALES_LIMIT,
        sales_remaining=None if user.is_verified else max(UNVERIFIED_SALES_LIMIT - sold, Decimal("0")),
    )


@router.get("/profile/me/verification", response_model=VerificationResponse)
def my_verification(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _response(db, current_user)


@router.post("/profile/me/verification", response_model=VerificationResponse)
def verify_me(
    payload: VerificationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not current_user.farmer_enabled:
        raise HTTPException(status_code=403, detail="Η επαλήθευση αφορά παραγωγούς.")
    if current_user.is_verified:
        raise HTTPException(status_code=400, detail="Ο λογαριασμός σου είναι ήδη επαληθευμένος.")

    afm = "".join(ch for ch in payload.vat_number if ch.isdigit())
    if not aade.valid_afm(afm):
        raise HTTPException(status_code=400, detail="Ο ΑΦΜ δεν είναι έγκυρος. Έλεγξε τα 9 ψηφία.")

    taken = db.scalar(
        select(User.id).where(
            User.vat_number == afm,
            User.id != current_user.id,
            User.verification_status.in_([VERIFIED, PENDING_REVIEW]),
        )
    )
    if taken:
        raise HTTPException(
            status_code=409,
            detail="Αυτός ο ΑΦΜ έχει ήδη δηλωθεί από άλλον λογαριασμό. Επικοινώνησε μαζί μας.",
        )

    try:
        info = aade.lookup(afm, name_for_stand_in=current_user.full_name)
    except aade.AfmNotFound:
        raise HTTPException(status_code=400, detail="Ο ΑΦΜ δεν βρέθηκε στο μητρώο της ΑΑΔΕ.")
    except aade.AadeUnavailable:
        raise HTTPException(
            status_code=503,
            detail="Η υπηρεσία της ΑΑΔΕ δεν απαντά αυτή τη στιγμή. Δοκίμασε ξανά σε λίγο.",
        )
    if not info.active:
        raise HTTPException(status_code=400, detail="Ο ΑΦΜ δεν είναι ενεργός στο μητρώο της ΑΑΔΕ.")

    current_user.vat_number = afm
    current_user.verification_name = info.name
    current_user.verification_kads = json.dumps(
        [{"code": a.code, "description": a.description, "primary": a.primary} for a in info.activities],
        ensure_ascii=False,
    )

    reasons = []
    if not any(a.agricultural for a in info.activities):
        reasons.append("δεν βρέθηκε αγροτικός ΚΑΔ")
    if not names_match(current_user.full_name, info.name):
        reasons.append("το όνομα στο μητρώο είναι διαφορετικό")

    if reasons:
        current_user.verification_status = PENDING_REVIEW
        current_user.verification_note = "Έλεγχος από την ομάδα: " + ", ".join(reasons) + "."
    else:
        current_user.verification_status = VERIFIED
        current_user.verified_at = datetime.now(timezone.utc)
        current_user.verification_note = None
    db.commit()
    db.refresh(current_user)
    return _response(db, current_user)


def check_sales_cap(db: Session, farm_owner_ids_and_amounts: dict[int, tuple[str, Decimal]]) -> None:
    """Refuses an order that would take an unverified farmer past the cap.
    Takes {farmer id: (farm name, value of this order)}; locks the farmers' rows
    so two buyers cannot pass the cap together."""
    if not farm_owner_ids_and_amounts:
        return
    farmers = db.execute(
        select(User)
        .where(User.id.in_(sorted(farm_owner_ids_and_amounts)))
        .order_by(User.id)
        .with_for_update()
    ).scalars().all()
    for farmer in farmers:
        if farmer.is_verified:
            continue
        farm_name, amount = farm_owner_ids_and_amounts[farmer.id]
        left = UNVERIFIED_SALES_LIMIT - sales_total(db, farmer.id)
        if amount > left:
            left_text = f"{max(left, Decimal('0')):.2f}".replace(".", ",")
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Ο παραγωγός «{farm_name}» μπορεί να δεχτεί ακόμα {left_text} € σε παραγγελίες, "
                    "μέχρι να επαληθεύσει τον λογαριασμό του. Μείωσε την ποσότητα ή δοκίμασε αργότερα."
                ),
            )
