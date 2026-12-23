from sqlalchemy import text

from app.db import engine


def test_migration_creates_pilot_hub_and_settings():
    # conftest truncates after each test, so check the structure through the schema, not seed rows.
    with engine.connect() as c:
        cols = {r[0] for r in c.execute(text(
            "select column_name from information_schema.columns where table_name='farms'"))}
        tables = {r[0] for r in c.execute(text(
            "select table_name from information_schema.tables where table_schema='public'"))}
    assert {"hubs", "app_settings"} <= tables
    assert {"latitude", "longitude", "hub_id", "grower_name"} <= cols
