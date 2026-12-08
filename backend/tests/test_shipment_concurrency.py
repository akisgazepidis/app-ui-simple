import json
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "http://localhost:8000"


def login(email: str, password: str) -> str:
    req = urllib.request.Request(
        BASE + "/auth/login",
        data=urllib.parse.urlencode({"username": email, "password": password}).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read().decode())["access_token"]


def api_req(method: str, path: str, token: str | None = None, payload: dict | None = None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        try:
            parsed = json.loads(raw) if raw else {"raw": ""}
        except json.JSONDecodeError:
            parsed = {"raw": raw}
        return e.code, parsed


def psql_query(sql: str) -> str:
    cmd = [
        "docker", "compose", "exec", "-T", "db",
        "psql", "-U", "farm_user", "-d", "farm_b2b",
        "-t", "-A", "-c", sql,
    ]
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.strip()

def get_valid_batch_quantity(batch_id: int = 1) -> float:
    row = psql_query(
        f"""
        SELECT min_order_kg, remaining_quantity_kg
        FROM harvest_batches
        WHERE id = {batch_id} AND status = 'OPEN';
        """
    )
    if not row:
        row = psql_query(
            """
            SELECT id, min_order_kg, remaining_quantity_kg
            FROM harvest_batches
            WHERE status = 'OPEN' AND remaining_quantity_kg >= min_order_kg
            ORDER BY id ASC
            LIMIT 1;
            """
        )
        assert row, "No OPEN batch with sufficient remaining_quantity_kg"
        _, min_kg, rem_kg = [x.strip() for x in row.split("|")]
    else:
        min_kg, rem_kg = [x.strip() for x in row.split("|")]

    qty = float(min_kg)
    assert qty <= float(rem_kg), f"min_order_kg ({qty}) > remaining_quantity_kg ({rem_kg})"
    return qty

def create_fresh_open_shipment(farmer_token: str) -> tuple[str, str]:
    buyer_token = None
    for email in ("buyer@example.com", "buyer1@example.com", "buyer2@example.com"):
        try:
            buyer_token = login(email, "Password123!")
            break
        except Exception:
            continue
    assert buyer_token, "Could not log in any buyer account"

    st, order_body = api_req(
        "POST", "/batches/1/orders", buyer_token, {"quantity_kg": get_valid_batch_quantity()}
    )
    assert st in (200, 201), f"Failed purchasing from batch 1: {st} {order_body}"
    order_id = order_body["id"]
    row = psql_query(
        f"""
        SELECT s.tracking_token, o.id
        FROM shipments s
        JOIN orders o ON o.id = s.order_id
        WHERE o.id = {order_id}
        LIMIT 1;
        """
    )
    if not row:
        row = psql_query(
            """
            SELECT s.tracking_token, o.id
            FROM shipments s
            JOIN orders o ON o.id = s.order_id
            WHERE o.status NOT IN ('DISPUTED', 'COMPLETED', 'CANCELLED', 'DELIVERED')
              AND s.status != 'DELIVERED'
              AND s.dispute_reason IS NULL
            ORDER BY s.id DESC
            LIMIT 1;
            """
        )
    assert row, "Could not find newly created shipment"
    token, oid = [x.strip() for x in row.split("|")]
    return token, oid


farmer_token = login("farmer2@example.com", "Password123!")

row = psql_query(
    """
    SELECT s.tracking_token, o.id
    FROM shipments s
    JOIN orders o ON o.id = s.order_id
    WHERE o.status NOT IN ('DISPUTED', 'COMPLETED', 'CANCELLED', 'DELIVERED')
      AND s.status != 'DELIVERED'
      AND s.dispute_reason IS NULL
    ORDER BY s.id ASC
    LIMIT 1;
    """
)

if row:
    token, order_id = [x.strip() for x in row.split("|")]
else:
    token, order_id = create_fresh_open_shipment(farmer_token)

print(f"Testing concurrent disputes on shipment={token}, order={order_id}")


def send_dispute(idx: int):
    return api_req(
        "POST",
        f"/shipments/{token}/dispute",
        farmer_token,
        {"dispute_reason": f"Concurrent dispute #{idx}"},
    )


with ThreadPoolExecutor(max_workers=2) as pool:
    results = list(pool.map(send_dispute, [1, 2]))

print("Concurrent results:", results)
statuses = sorted(r[0] for r in results)
assert statuses == [200, 400], f"Expected [200, 400], got {statuses}"

saved_reason = psql_query(f"SELECT dispute_reason FROM shipments WHERE tracking_token = '{token}';")
print("Saved dispute_reason:", saved_reason)
assert saved_reason in {"Concurrent dispute #1", "Concurrent dispute #2"}

print("CONCURRENCY CHECK PASSED")