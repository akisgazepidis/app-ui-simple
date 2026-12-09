"""Manage courier accounts. Couriers sign in at /courier, never to the app.

Run inside the backend container, e.g.:

    docker exec -it farm_b2b_api python scripts/courier_admin.py list
    docker exec -it farm_b2b_api python scripts/courier_admin.py create --name "Γιώργος Παπάς" --email giorgos@example.com --phone 6900000000 --area Κορινθία
    docker exec -it farm_b2b_api python scripts/courier_admin.py set-area --email giorgos@example.com --area Κορινθία
    docker exec -it farm_b2b_api python scripts/courier_admin.py set-address --email giorgos@example.com --address "Οδός 1, Κόρινθος"
    docker exec -it farm_b2b_api python scripts/courier_admin.py seed-test-areas
    docker exec -it farm_b2b_api python scripts/courier_admin.py assign-pending
    docker exec -it farm_b2b_api python scripts/courier_admin.py reset-password --email giorgos@example.com
    docker exec -it farm_b2b_api python scripts/courier_admin.py deactivate --email giorgos@example.com
    docker exec -it farm_b2b_api python scripts/courier_admin.py activate --email giorgos@example.com

create and reset-password print a new random password once. seed-test-areas
creates one test courier per area that has none (all with one shared password,
printed once); assign-pending gives orders still waiting at the farm to the
courier of their farm's area.
"""

import argparse
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from app.auth import hash_password  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.greece_areas import AREAS, is_area  # noqa: E402
from app.models import Courier, Farm, HarvestBatch, Order, Shipment, ShipmentStatus  # noqa: E402

GREEK_TO_LATIN = dict(
    zip(
        "αάβγδεέζηήθιίϊΐκλμνξοόπρσςτυύϋΰφχψωώ",
        ["a", "a", "v", "g", "d", "e", "e", "z", "i", "i", "th", "i", "i", "i", "i", "k", "l", "m", "n", "x",
         "o", "o", "p", "r", "s", "s", "t", "y", "y", "y", "y", "f", "ch", "ps", "o", "o"],
    )
)


def slug(area: str) -> str:
    latin = "".join(GREEK_TO_LATIN.get(ch, ch) for ch in area.lower())
    return "-".join("".join(ch if ch.isalnum() else " " for ch in latin).split())


def test_address(area: str) -> str:
    return f"Σημείο παραλαβής {area} (δοκιμαστική διεύθυνση)"


def check_area(area: str) -> str:
    area = area.strip()
    if not is_area(area):
        raise SystemExit(f"Unknown area: {area}. Use one of the app's areas, e.g. Κορινθία.")
    return area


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
    create.add_argument("--area")
    create.add_argument("--address", help="Where farmers bring their orders")
    set_address = commands.add_parser("set-address")
    set_address.add_argument("--email", required=True)
    set_address.add_argument("--address", required=True)
    set_area = commands.add_parser("set-area")
    set_area.add_argument("--email", required=True)
    set_area.add_argument("--area", required=True)
    commands.add_parser("seed-test-areas")
    commands.add_parser("assign-pending")
    for name in ("reset-password", "deactivate", "activate"):
        commands.add_parser(name).add_argument("--email", required=True)

    args = parser.parse_args()
    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        if args.command == "list":
            for c in db.execute(select(Courier).order_by(Courier.id)).scalars():
                state = "active" if c.is_active else "INACTIVE"
                print(f"{c.id:>3}  {c.email:<45} {c.full_name:<40} {c.region or '-':<32} {state}")
            return

        if args.command == "seed-test-areas":
            covered = set(db.execute(select(Courier.region).where(Courier.region.is_not(None))).scalars())
            password = new_password()
            created = 0
            for area in AREAS:
                if area in covered:
                    continue
                email = f"courier.{slug(area)}@example.com"
                if db.execute(select(Courier.id).where(Courier.email == email)).scalar_one_or_none():
                    continue
                db.add(Courier(full_name=f"Διανομέας {area}", email=email, region=area,
                               address=test_address(area), phone="2100000000",
                               password_hash=hash_password(password)))
                created += 1
            # Test couriers made before addresses existed get one too.
            for c in db.execute(select(Courier).where(Courier.email.like("courier.%@example.com"))).scalars():
                if c.region and not c.address:
                    c.address = test_address(c.region)
                if not c.phone:
                    c.phone = "2100000000"
            db.commit()
            print(f"Created {created} test couriers (one per area).")
            if created:
                print(f"Password for all of them: {password}")
            return

        if args.command == "assign-pending":
            rows = db.execute(
                select(Shipment, Farm)
                .join(Order, Order.id == Shipment.order_id)
                .join(HarvestBatch, HarvestBatch.id == Order.batch_id)
                .join(Farm, Farm.id == HarvestBatch.farm_id)
                .where(Shipment.status == ShipmentStatus.PENDING_DROPOFF, Shipment.courier_id.is_(None))
            ).all()
            couriers = {
                c.region: c for c in db.execute(
                    select(Courier).where(Courier.is_active.is_(True), Courier.region.is_not(None)).order_by(Courier.id.desc())
                ).scalars()
            }
            assigned = 0
            for shipment, farm in rows:
                courier = couriers.get((farm.region or "").strip())
                if courier:
                    shipment.courier_id = courier.id
                    assigned += 1
                    print(f"Shipment {shipment.id} ({farm.region}) -> {courier.email}")
            db.commit()
            print(f"Assigned {assigned} of {len(rows)} waiting shipments.")
            return

        if args.command == "create":
            email = args.email.strip().lower()
            if db.execute(select(Courier.id).where(Courier.email == email)).scalar_one_or_none():
                raise SystemExit(f"A courier with email {email} already exists")
            password = new_password()
            area = check_area(args.area) if args.area else None
            db.add(Courier(full_name=args.name.strip(), email=email, phone=args.phone, region=area,
                           address=(args.address or "").strip() or None,
                           password_hash=hash_password(password)))
            db.commit()
            print(f"Created courier {email}\nPassword: {password}\nSign in at <server>/courier")
            return

        courier = find(db, args.email)
        if args.command == "set-address":
            courier.address = args.address.strip()
            db.commit()
            print(f"{courier.email}: farmers bring orders to {courier.address}")
        elif args.command == "set-area":
            courier.region = check_area(args.area)
            db.commit()
            print(f"{courier.email} now covers {courier.region}")
        elif args.command == "reset-password":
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
