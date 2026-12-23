"""Brings the database to the latest schema: ``python -m app.migrate``.

A database made before migrations existed (it has tables but no alembic_version)
is first marked as being at the baseline, then upgraded. A new, empty database
is built by the migrations from the start. Nothing is ever dropped here.
"""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.db import engine

BASELINE = "0001"
ROOT = Path(__file__).resolve().parent.parent


def upgrade() -> None:
    config = Config(str(ROOT / "alembic.ini"))
    config.set_main_option("script_location", str(ROOT / "alembic"))
    tables = set(inspect(engine).get_table_names())
    if "users" in tables and "alembic_version" not in tables:
        command.stamp(config, BASELINE)
    command.upgrade(config, "head")


if __name__ == "__main__":
    upgrade()
