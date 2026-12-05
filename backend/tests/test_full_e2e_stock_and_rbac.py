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


# Reset batch 1 stock to 200kg so we can verify 100kg deduction
psql_query("UPDATE harvest_batches SET remaining_quantity_kg = 200.00, min_order_kg = 100.00, status = 'OPEN' WHERE id = 1;")
stock_before = float(psql_query("SELECT remaining_quantity_kg FROM harvest_batches WHERE id = 1;"))

farmer_email = psql_query(
    "SELECT u.email FROM harvest_batches hb JOIN farms f ON f.id = hb.farm_id JOIN users u ON u.id = f.owner_id WHERE hb.id = 1;"
)
buyer_email = psql_query("SELECT email FROM users WHERE role = 'BUYER' ORDER BY id ASC LIMIT 1;")
outsider_email = psql_query(
    f"SELECT email FROM users WHERE email NOT IN ('{farmer_email}', '{buyer_email}') ORDER BY id ASC LIMIT 1;"
)

farmer_token = login(farmer_email, "Password123!")
buyer_token = login(buyer_email, "Password123!")
outsider_token = login(outsider_email, "Password123!") if outsider_email else None

# 1. Create & accept 100kg bid
st_b, bid = api_req("POST", "/batches/1/bids", buyer_token, {"quantity_kg": 100.0, "offered_price_per_kg": 3.2})
assert st_b in (200, 201), f"Bid failed: {st_b} {bid}"

st_acc, acc = api_req("POST", f"/bids/{bid['id']}/accept", farmer_token, {})
assert st_acc in (200, 201), f"Accept failed: {st_acc} {acc}"

stock_after = float(psql_query("SELECT remaining_quantity_kg FROM harvest_batches WHERE id = 1;"))
print(f"Batch 1 stock: {stock_before} -> {stock_after}")
assert stock_after == stock_before - 100.0, f"Expected stock {stock_before - 100.0}, got {stock_after}"

order_id = psql_query(f"SELECT id FROM orders WHERE bid_id = {bid['id']} ORDER BY id DESC LIMIT 1;")
token = psql_query(f"SELECT tracking_token FROM shipments WHERE order_id = {order_id};")
assert order_id and token, f"Missing order/shipment for bid {bid['id']}"

# 2. Outsider cannot update shipment status
if outsider_token:
    st_out, res_out = api_req("POST", f"/shipments/{token}/status", outsider_token, {"status": "DROPPED_OFF"})
    print(f"Outsider status update ({outsider_email}): {st_out} {res_out}")
    assert st_out in (401, 403), f"Expected 401/403 for outsider, got {st_out}"

# 3. Full happy path to ACCEPTED / COMPLETED
for next_status, actor in [
    ("DROPPED_OFF", farmer_token),
    ("OUT_FOR_DELIVERY", farmer_token),
    ("DELIVERED", buyer_token),
    ("ACCEPTED", buyer_token),
]:
    st, body = api_req("POST", f"/shipments/{token}/status", actor, {"status": next_status})
    assert st == 200, f"Failed {next_status}: {st} {body}"

# 4. Terminal state blocks further transitions
st_post, res_post = api_req("POST", f"/shipments/{token}/status", buyer_token, {"status": "DELIVERED"})
print(f"Post-ACCEPTED transition attempt: {st_post} {res_post}")
assert st_post == 400, f"Expected 400 after ACCEPTED, got {st_post}"

db_state = psql_query(
    f"""
    SELECT s.status, o.status
    FROM shipments s
    JOIN orders o ON o.id = s.order_id
    WHERE s.tracking_token = '{token}';
    """
)
print("Final DB shipment_status | order_status:", db_state)
assert db_state == "ACCEPTED|COMPLETED", f"Unexpected final state: {db_state}"
print("FULL E2E STOCK AND RBAC PASSED")