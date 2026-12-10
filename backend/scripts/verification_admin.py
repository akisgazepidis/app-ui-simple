"""Check farmers' verification requests by hand.

A request waits here (PENDING_REVIEW) when ΑΑΔΕ's answer was not clear: no
agricultural activity code (ΚΑΔ), or a registered name that is not the
user's (e.g. a company). Look at it, ask the farmer for a document if needed
(e.g. their ΜΑΑΕ certificate), then approve or reject.

    docker exec -it farm_b2b_api python scripts/verification_admin.py list
    docker exec -it farm_b2b_api python scripts/verification_admin.py approve --email farmer@example.com
    docker exec -it farm_b2b_api python scripts/verification_admin.py reject --email farmer@example.com --reason "Ο ΑΦΜ ανήκει σε άλλο πρόσωπο."
    docker exec -it farm_b2b_api python scripts/verification_admin.py unverify --email farmer@example.com
"""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import User  # noqa: E402
from app.verification import PENDING_REVIEW, UNVERIFIED, VERIFIED, sales_total  # noqa: E402


def _user(db, email: str) -> User:
    user = db.scalar(select(User).where(User.email == email.lower()))
    if user is None:
        sys.exit(f"No user {email}")
    return user


def list_pending(_args) -> None:
    with SessionLocal() as db:
        users = db.scalars(
            select(User).where(User.verification_status == PENDING_REVIEW).order_by(User.id)
        ).all()
        if not users:
            print("No requests waiting.")
        for user in users:
            kads = json.loads(user.verification_kads or "[]")
            print(f"- {user.email}  ({user.full_name})")
            print(f"    ΑΦΜ {user.vat_number} · μητρώο: {user.verification_name}")
            for kad in kads:
                print(f"    ΚΑΔ {kad['code']} {kad['description']}{' (κύρια)' if kad['primary'] else ''}")
            print(f"    {user.verification_note or ''}  Πωλήσεις: {sales_total(db, user.id)} €")


def approve(args) -> None:
    with SessionLocal() as db:
        user = _user(db, args.email)
        user.verification_status = VERIFIED
        user.verified_at = datetime.now(timezone.utc)
        user.verification_note = None
        db.commit()
        print(f"{user.email} is verified.")


def reject(args) -> None:
    with SessionLocal() as db:
        user = _user(db, args.email)
        user.verification_status = UNVERIFIED
        user.verified_at = None
        user.verification_note = args.reason
        db.commit()
        print(f"{user.email} is not verified: {args.reason}")


def unverify(args) -> None:
    with SessionLocal() as db:
        user = _user(db, args.email)
        user.verification_status = UNVERIFIED
        user.verified_at = None
        db.commit()
        print(f"{user.email} is no longer verified.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list").set_defaults(run=list_pending)
    p = sub.add_parser("approve")
    p.add_argument("--email", required=True)
    p.set_defaults(run=approve)
    p = sub.add_parser("reject")
    p.add_argument("--email", required=True)
    p.add_argument("--reason", required=True, help="Shown to the farmer in the app.")
    p.set_defaults(run=reject)
    p = sub.add_parser("unverify")
    p.add_argument("--email", required=True)
    p.set_defaults(run=unverify)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
