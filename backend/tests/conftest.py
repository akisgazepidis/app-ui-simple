"""Safe test setup.

The tests run the app in-process (FastAPI TestClient) against a separate database
whose name ends in ``_test``. They never touch the database the app normally uses.
If the configured database does not end in ``_test``, pytest stops before it
imports the app, so a wrong setting cannot reach real data.

Settings (all optional):
  TEST_DATABASE_URL  full URL; default is built from POSTGRES_* or the local defaults
                     of docker-compose, with database name ``farm_b2b_test``.
"""

import os
import sys
import uuid
from datetime import date

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

collect_ignore_glob = ["legacy_live/*"]


def _test_url():
    explicit = os.getenv("TEST_DATABASE_URL")
    if explicit:
        return make_url(explicit)
    user = os.getenv("POSTGRES_USER", "farm_user")
    password = os.getenv("POSTGRES_PASSWORD", "farm_password")
    host = os.getenv("TEST_DB_HOST", "localhost")
    return make_url(f"postgresql+psycopg2://{user}:{password}@{host}:5432/farm_b2b_test")


TEST_URL = _test_url()
if not (TEST_URL.database or "").endswith("_test"):
    pytest.exit(
        f"Refusing to run: the test database must end in '_test', got '{TEST_URL.database}'.",
        returncode=2,
    )

# Must happen before `app` is imported: app.db reads DATABASE_URL at import time.
os.environ["DATABASE_URL"] = TEST_URL.render_as_string(hide_password=False)
os.environ.setdefault("APP_ENV", "development")
os.environ.setdefault("JWT_SECRET_KEY", "test-only-secret-" + "x" * 32)
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))


def _create_database_if_missing():
    admin = create_engine(TEST_URL.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": TEST_URL.database}
        ).scalar()
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{TEST_URL.database}"'))
    admin.dispose()


_create_database_if_missing()

from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _schema():
    # The test schema is built by the migrations, so they are tested too.
    from sqlalchemy import text as _text
    with engine.begin() as conn:
        conn.execute(_text("DROP SCHEMA public CASCADE"))
        conn.execute(_text("CREATE SCHEMA public"))
    from app.migrate import upgrade
    upgrade()
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def _clean_tables():
    yield
    names = ", ".join(f'"{t.name}"' for t in reversed(Base.metadata.sorted_tables))
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))


# Decision 24/12 (phase 1): a seller takes each order to the courier of the farm's area, so a farm
# can sell only where there is one. Every test starts with a courier for the areas the tests use.
COURIER_PASSWORD = "Courier-pass-123"
COURIER_EMAILS = {
    "Αιτωλοακαρνανία": "courier-aitoloakarnania@example.com",
    "Αττική": "courier-attiki@example.com",
}
_COURIER_HASH: list[str] = []


@pytest.fixture(autouse=True)
def _couriers():
    from app.auth import hash_password
    if not _COURIER_HASH:
        _COURIER_HASH.append(hash_password(COURIER_PASSWORD))
    with engine.begin() as conn:
        for region, email in COURIER_EMAILS.items():
            conn.execute(text(
                "INSERT INTO couriers(email, password_hash, full_name, region, address, is_active) "
                "VALUES (:e, :p, :n, :r, :a, true)"
            ), {"e": email, "p": _COURIER_HASH[0], "n": f"Μεταφορέας {region}", "r": region,
                "a": f"Αποθήκη {region}"})
    yield


@pytest.fixture()
def client():
    # No `with`: the startup job that completes orders in the background is not started.
    return TestClient(app)


PASSWORD = "Password123!"
DELIVERY = {
    "name": "Test Buyer",
    "phone": "2100000000",
    "address": "Odos 1",
    "city": "Athina",
    "postal_code": "10000",
}


class Api:
    """Small helpers that create the data a test needs, with unique emails."""

    def __init__(self, client: TestClient):
        self.c = client

    def user(self, label="user"):
        email = f"{label}-{uuid.uuid4().hex[:8]}@example.com"
        r = self.c.post(
            "/auth/register",
            json={"email": email, "password": PASSWORD, "full_name": label.title()},
        )
        assert r.status_code == 201, r.text
        body = r.json()
        return {"email": email, "token": body["access_token"], "id": body["user"]["id"]}

    @staticmethod
    def h(user):
        return {"Authorization": f"Bearer {user['token']}"}

    def seller(self, label="farmer"):
        """A user who has declared their own sorter, so they can list harvests."""
        user = self.user(label)
        r = self.c.patch("/profile/me", headers=self.h(user), json={"has_sorter": True})
        assert r.status_code == 200, r.text
        return user

    def farmer_with_batch(self, kg="200.00", min_kg="30.00", price="1.00", product="Πορτοκάλια"):
        farmer = self.seller("farmer")
        r = self.c.post(
            "/farms", headers=self.h(farmer), json={"name": "Farm", "region": "Αιτωλοακαρνανία"}
        )
        assert r.status_code == 201, r.text
        farm_id = r.json()["id"]
        r = self.c.post(
            "/batches",
            headers=self.h(farmer),
            json={
                "farm_id": farm_id,
                "product_name": product,
                "quality_grade": "GRADE_A",
                "packaging_type": "CRATE",
                "total_quantity_kg": kg,
                "min_order_kg": min_kg,
                "starting_price_per_kg": price,
                "harvest_date": date.today().isoformat(),
            },
        )
        assert r.status_code == 201, r.text
        return farmer, r.json()


@pytest.fixture()
def api(client):
    return Api(client)
