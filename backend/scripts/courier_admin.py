"""Manage courier accounts. Couriers sign in at /courier, never to the app.

Run inside the backend container, e.g.:

    docker exec -it farm_b2b_api python scripts/courier_admin.py list
    docker exec -it farm_b2b_api python scripts/courier_admin.py create --name "Γιώργος Παπάς" --email giorgos@example.com --phone 6900000000
    docker exec -it farm_b2b_api python scripts/courier_admin.py reset-password --email giorgos@example.com
    docker exec -it farm_b2b_api python scripts/courier_admin.py deactivate --email giorgos@example.com
    docker exec -it farm_b2b_api python scripts/courier_admin.py activate --email giorgos@example.com

create and reset-password print a new random password once.
"""

import argparse
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from app.auth import hash_password  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.models import Courier  # noqa: E402


def new_password() -> str:
    return secrets.token_urlsafe(9)


def find(db, email: str) -> Courier:
    courier = db.execute(select(Courier).where(Courier.email == email.strip().lower())).scalar_one_or_none()
    if not courier:
        raise SystemExit(f"No courier with email {email}")
    return courier


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("list")
    create = commands.add_parser("create")
    create.add_argument("--name", required=True)
    create.add_argument("--email", required=True)
    create.add_argument("--phone")
    for name in ("reset-password", "deactivate", "activate"):
        commands.add_parser(name).add_argument("--email", required=True)

    args = parser.parse_args()
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        if args.command == "list":
            for c in db.execute(select(Courier).order_by(Courier.id)).scalars():
                state = "active" if c.is_active else "INACTIVE"
                print(f"{c.id:>3}  {c.email:<35} {c.full_name:<30} {c.phone or '':<15} {state}")
            return

        if args.command == "create":
            email = args.email.strip().lower()
            if db.execute(select(Courier.id).where(Courier.email == email)).scalar_one_or_none():
                raise SystemExit(f"A courier with email {email} already exists")
            password = new_password()
            db.add(Courier(full_name=args.name.strip(), email=email, phone=args.phone, password_hash=hash_password(password)))
            db.commit()
            print(f"Created courier {email}\nPassword: {password}\nSign in at <server>/courier")
            return

        courier = find(db, args.email)
        if args.command == "reset-password":
            password = new_password()
            courier.password_hash = hash_password(password)
            db.commit()
            print(f"New password for {courier.email}: {password}")
        elif args.command == "deactivate":
            courier.is_active = False
            db.commit()
            print(f"Deactivated {courier.email}: signed out everywhere")
        elif args.command == "activate":
            courier.is_active = True
            db.commit()
            print(f"Activated {courier.email}")


if __name__ == "__main__":
    main()
