"""Slows down guessing: too many failed sign-ins (or sign-ups, or reset
requests) from the same email or network address within a window and the
next ones are refused for a while.

Kept in the database so the count survives restarts and is shared by every
API worker. Behind a proxy, start uvicorn with --proxy-headers so the
address is the user's, not the proxy's.
"""

import random
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import AuthFailure

WINDOW = timedelta(minutes=15)
KEEP_FOR = timedelta(days=1)

# How many attempts a window allows, per kind of key.
LOGIN_PER_EMAIL = 5
LOGIN_PER_IP = 30
REGISTER_PER_IP = 10
RESET_REQUEST_PER_IP = 10
PASSWORD_CHECK_PER_USER = 5  # current password on change / delete account


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _count(db: Session, key: str) -> tuple[int, datetime | None]:
    count, oldest = db.execute(
        select(func.count(AuthFailure.id), func.min(AuthFailure.created_at)).where(
            AuthFailure.key == key, AuthFailure.created_at > _now() - WINDOW
        )
    ).one()
    return count, oldest


def ensure_allowed(db: Session, limits: dict[str, int]) -> None:
    """Raises 429 if any key has used up its attempts for the window."""
    for key, limit in limits.items():
        count, oldest = _count(db, key)
        if count >= limit:
            wait = WINDOW - (_now() - oldest) if oldest else WINDOW
            minutes = max(1, int(wait.total_seconds() + 59) // 60)
            raise HTTPException(
                status_code=429,
                detail=f"Πολλές προσπάθειες. Δοκίμασε ξανά σε {minutes} λεπτά.",
            )


def record(db: Session, *keys: str) -> None:
    """Counts one attempt against each key and commits."""
    for key in keys:
        db.add(AuthFailure(key=key, created_at=_now()))
    if random.random() < 0.02:  # now and then, forget old attempts
        db.execute(delete(AuthFailure).where(AuthFailure.created_at < _now() - KEEP_FOR))
    db.commit()


def clear(db: Session, key: str) -> None:
    """A success wipes the count for that key (the caller commits)."""
    db.execute(delete(AuthFailure).where(AuthFailure.key == key))
