import json
import subprocess
import urllib.error
import urllib.parse
import urllib.request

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


row = psql_query(
    """
    SELECT id, min_order_kg, remaining_quantity_kg, starting_price_per_kg
    FROM harvest_batches
    WHERE status = 'OPEN' AND remaining_quantity_kg >= min_order_kg
    ORDER BY id ASC
    LIMIT 1;
    """
)
assert row, "No OPEN batch with remaining_quantity_kg >= min_order_kg"
batch_id, min_kg_s, rem_before_s, price_s = [x.strip() for x in row.split("|")]
batch_id = int(batch_id)
qty = float(min_kg_s)
rem_before = float(rem_before_s)
price = float(price_s)

farmer_email = psql_query(
    f"""
    SELECT u.email
    FROM harvest_batches hb
    JOIN farms f ON f.id = hb.farm_id
    JOIN users u ON u.id = f.owner_id
    WHERE hb.id = {batch_id}
    LIMIT 1;
    """
)
assert farmer_email, f"No farmer found for batch {batch_id}"
farmer_token = login(farmer_email, "Password123!")

buyer_token = None
for b_email in ("buyer@example.com", "buyer1@example.com", "buyer2@example.com"):
    try:
        buyer_token = login(b_email, "Password123!")
        break
    except Exception:
        continue
assert buyer_token, "No buyer account available"

st1, bid1 = api_req("POST", f"/batches/{batch_id}/bids", buyer_token, {"quantity_kg": qty, "offered_price_per_kg": price})
assert st1 in (200, 201), f"Bid failed: {st1} {bid1}"

st_acc1, acc1 = api_req("POST", f"/bids/{bid1['id']}/accept", farmer_token, {})
assert st_acc1 in (200, 201), f"Accept bid failed: {st_acc1} {acc1}"

rem_after, batch_status = [
    x.strip()
    for x in psql_query(f"SELECT remaining_quantity_kg, status FROM harvest_batches WHERE id = {batch_id};").split("|")
]
rem_after_f = float(rem_after)
print(f"Batch {batch_id}: remaining {rem_before} -> {rem_after_f}, status={batch_status}")
assert abs((rem_before - qty) - rem_after_f) < 1e-6, f"Expected {rem_before - qty}, got {rem_after_f}"

st_after_bid, after_bid = api_req("POST", f"/batches/{batch_id}/bids", buyer_token, {"quantity_kg": qty, "offered_price_per_kg": price})
print(f"Bid after batch depleted/closed: {st_after_bid} {after_bid}")
assert st_after_bid >= 400, f"Expected error when bidding on depleted/closed batch, got {st_after_bid}"

print("BID ACCEPT STOCK CHECK PASSED")