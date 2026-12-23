"""The user's own account: password change, password reset by email code,
and deleting the account.

Deleting keeps the orders (they are sales records the farmers and the
platform must keep) but removes everything that identifies the person:
name, email, phone, VAT number, addresses, photos, push tokens. A farmer's
open lots are closed and the farm disappears from the app.
"""

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from loguru import logger
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app import ratelimit
from app.auth import (
    SECRET_KEY,
    create_access_token,
    get_current_user,
    hash_password,
    revoke_tokens,
    verify_password,
)
from app.db import get_db
from app.mailer import send_email
from app.models import (
    BatchStatus,
    Farm,
    HarvestBatch,
    Order,
    OrderStatus,
    PasswordReset,
    PushToken,
    User,
)
from app.schemas import (
    AccountDelete,
    PasswordChange,
    PasswordResetConfirm,
    PasswordResetRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter()

RESET_CODE_MINUTES = 15
RESET_MAX_ATTEMPTS = 5
RESET_RESEND_SECONDS = 60
# Orders still under way: the account cannot be deleted while it has any.
OPEN_ORDER_STATUSES = (
    OrderStatus.ESCROW_LOCKED,
    OrderStatus.IN_TRANSIT,
    OrderStatus.DELIVERED,
    OrderStatus.DISPUTED,
)


def _code_hash(code: str) -> str:
    return hmac.new(SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _check_own_password(db: Session, user: User, password: str, wrong_message: str) -> None:
    """The current password, asked again before a sensitive change. A stolen
    token alone cannot be used to guess it: a few wrong tries and it waits."""
    key = f"password-check:{user.id}"
    ratelimit.ensure_allowed(db, {key: ratelimit.PASSWORD_CHECK_PER_USER})
    if not verify_password(password, user.password_hash):
        ratelimit.record(db, key)
        raise HTTPException(status_code=400, detail=wrong_message)
    ratelimit.clear(db, key)


def _signed_in(user: User) -> TokenResponse:
    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/profile/me/password", response_model=TokenResponse)
def change_password(
    payload: PasswordChange,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Signs out every other device; this one gets a fresh token."""
    _check_own_password(db, current_user, payload.current_password, "Ο τρέχων κωδικός δεν είναι σωστός.")
    current_user.password_hash = hash_password(payload.new_password)
    revoke_tokens(current_user)
    db.commit()
    db.refresh(current_user)
    return _signed_in(current_user)


@router.post("/auth/password-reset/request", status_code=status.HTTP_204_NO_CONTENT)
def request_password_reset(
    payload: PasswordResetRequest,
    request: Request,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Emails a 6-digit code. Answers the same whether or not the email has an
    account, so the form cannot be used to find out who is registered."""
    # Each code allows a few guesses: limiting new codes limits guesses overall.
    email_key = f"reset-email:{payload.email.lower()}"
    ip_key = f"reset-ip:{ratelimit.client_ip(request)}"
    ratelimit.ensure_allowed(
        db, {email_key: ratelimit.LOGIN_PER_EMAIL, ip_key: ratelimit.RESET_REQUEST_PER_IP}
    )
    ratelimit.record(db, email_key, ip_key)

    user = db.scalar(
        select(User).where(User.email == payload.email.lower(), User.is_active.is_(True))
    )
    if user is None:
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    latest = db.scalar(
        select(PasswordReset)
        .where(PasswordReset.user_id == user.id)
        .order_by(PasswordReset.created_at.desc())
        .limit(1)
    )
    if latest and latest.created_at and _now() - latest.created_at < timedelta(seconds=RESET_RESEND_SECONDS):
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    # Only the newest code works.
    db.execute(
        update(PasswordReset)
        .where(PasswordReset.user_id == user.id, PasswordReset.used_at.is_(None))
        .values(used_at=_now())
    )
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        PasswordReset(
            user_id=user.id,
            code_hash=_code_hash(code),
            expires_at=_now() + timedelta(minutes=RESET_CODE_MINUTES),
        )
    )
    db.commit()

    background.add_task(
        send_email,
        user.email,
        f"Κωδικός επαναφοράς: {code}",
        f"Γεια σου {user.full_name},\n\n"
        f"Ο κωδικός για να ορίσεις νέο κωδικό πρόσβασης είναι: {code}\n\n"
        f"Ισχύει για {RESET_CODE_MINUTES} λεπτά. Αν δεν το ζήτησες εσύ, αγνόησε αυτό το email: "
        "ο κωδικός σου δεν αλλάζει.\n",
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/password-reset/confirm", response_model=TokenResponse)
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    """A right code sets the new password and signs the user in."""
    wrong = HTTPException(status_code=400, detail="Ο κωδικός είναι λάθος ή έχει λήξει.")
    user = db.scalar(
        select(User).where(User.email == payload.email.lower(), User.is_active.is_(True))
    )
    if user is None:
        raise wrong

    reset = db.scalar(
        select(PasswordReset)
        .where(
            PasswordReset.user_id == user.id,
            PasswordReset.used_at.is_(None),
            PasswordReset.expires_at > _now(),
        )
        .order_by(PasswordReset.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if reset is None or reset.attempts >= RESET_MAX_ATTEMPTS:
        raise wrong

    if not hmac.compare_digest(reset.code_hash, _code_hash(payload.code.strip())):
        reset.attempts += 1
        if reset.attempts >= RESET_MAX_ATTEMPTS:
            reset.used_at = _now()
        db.commit()
        raise wrong

    reset.used_at = _now()
    user.password_hash = hash_password(payload.new_password)
    # Whoever may have had the old password is signed out.
    revoke_tokens(user)
    ratelimit.clear(db, f"login-email:{user.email}")
    db.commit()
    db.refresh(user)
    return _signed_in(user)


def _remove_photos(user_id: int) -> None:
    # Imported here: main.py imports this module.
    from app.main import AVATAR_BUCKET, _get_avatar_s3_client

    try:
        s3 = _get_avatar_s3_client()
        for key in (f"avatars/{user_id}/avatar.jpg", f"covers/{user_id}/cover.jpg"):
            s3.delete_object(Bucket=AVATAR_BUCKET, Key=key)
    except Exception as error:  # the account is gone either way
        logger.warning("Could not remove photos of deleted user {}: {}", user_id, error)


@router.post("/profile/me/delete", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    payload: AccountDelete,
    background: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_own_password(db, current_user, payload.password, "Ο κωδικός δεν είναι σωστός.")

    open_purchases = db.scalar(
        select(Order.id)
        .where(Order.buyer_id == current_user.id, Order.status.in_(OPEN_ORDER_STATUSES))
        .limit(1)
    )
    open_sales = db.scalar(
        select(Order.id)
        .join(HarvestBatch, Order.batch_id == HarvestBatch.id)
        .join(Farm, HarvestBatch.farm_id == Farm.id)
        .where(Farm.owner_id == current_user.id, Order.status.in_(OPEN_ORDER_STATUSES))
        .limit(1)
    )
    if open_purchases or open_sales:
        raise HTTPException(
            status_code=409,
            detail="Έχεις παραγγελίες σε εξέλιξη. Ο λογαριασμός μπορεί να διαγραφεί όταν ολοκληρωθούν.",
        )

    user_id = current_user.id
    farm_ids = select(Farm.id).where(Farm.owner_id == user_id)
    db.execute(
        update(HarvestBatch)
        .where(HarvestBatch.farm_id.in_(farm_ids), HarvestBatch.status == BatchStatus.OPEN)
        .values(status=BatchStatus.CLOSED)
    )
    db.execute(delete(PushToken).where(PushToken.user_id == user_id))
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user_id))

    had_photos = bool(current_user.avatar_url or current_user.cover_url)
    current_user.email = f"deleted-{user_id}-{uuid.uuid4().hex[:8]}@deleted.invalid"
    current_user.password_hash = hash_password(secrets.token_urlsafe(32))
    current_user.full_name = "Διαγραμμένος χρήστης"
    for field in (
        "phone", "birth_date", "business_name", "vat_number", "region",
        "avatar_url", "cover_url", "delivery_address", "delivery_city", "delivery_postal_code",
    ):
        setattr(current_user, field, None)
    current_user.farmer_enabled = False
    current_user.is_active = False
    revoke_tokens(current_user)
    db.commit()

    if had_photos:
        background.add_task(_remove_photos, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
