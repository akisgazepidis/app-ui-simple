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


# Ensure batch 1 has stock for 1 order
psql_query("UPDATE harvest_batches SET remaining_quantity_kg = 100.00, min_order_kg = 100.00, status = 'OPEN' WHERE id = 1;")

farmer_email = psql_query(
    "SELECT u.email FROM harvest_batches hb JOIN farms f ON f.id = hb.farm_id JOIN users u ON u.id = f.owner_id WHERE hb.id = 1;"
)
buyer_email = psql_query("SELECT email FROM users WHERE role = 'BUYER' ORDER BY id ASC LIMIT 1;")

farmer_token = login(farmer_email, "Password123!")
buyer_token = login(buyer_email, "Password123!")

# 1. Create & accept bid
st_b, bid = api_req("POST", "/batches/1/bids", buyer_token, {"quantity_kg": 100.0, "offered_price_per_kg": 3.0})
assert st_b in (200, 201), f"Bid failed: {st_b} {bid}"

st_acc, acc = api_req("POST", f"/bids/{bid['id']}/accept", farmer_token, {})
assert st_acc in (200, 201), f"Accept failed: {st_acc} {acc}"

order_id = psql_query(f"SELECT id FROM orders WHERE bid_id = {bid['id']} ORDER BY id DESC LIMIT 1;")
assert order_id, f"No order found for bid {bid['id']}"

token = psql_query(f"SELECT tracking_token FROM shipments WHERE order_id = {order_id};")
assert token, f"No shipment found for order {order_id}"

# 2. Advance to DROPPED_OFF
st_drop, res_drop = api_req("POST", f"/shipments/{token}/status", farmer_token, {"status": "DROPPED_OFF"})
assert st_drop == 200, f"DROPPED_OFF failed: {st_drop} {res_drop}"

# 3. Empty dispute reason should fail with 400
st_empty, res_empty = api_req("POST", f"/shipments/{token}/dispute", buyer_token, {"dispute_reason": "   "})
print(f"Empty dispute reason: {st_empty} {res_empty}")
assert st_empty == 400, f"Expected 400 for empty dispute reason, got {st_empty}"

# 4. Open dispute
st_disp, res_disp = api_req(
    "POST",
    f"/shipments/{token}/dispute",
    buyer_token,
    {"dispute_reason": "Damaged pallets upon arrival"},
)
print(f"Open dispute: {st_disp} {res_disp}")
assert st_disp == 200, f"Dispute failed: {st_disp} {res_disp}"

# 5. Advancing shipment after dispute should fail with 400
st_adv, res_adv = api_req("POST", f"/shipments/{token}/status", farmer_token, {"status": "OUT_FOR_DELIVERY"})
print(f"Advance after dispute: {st_adv} {res_adv}")
assert st_adv == 400, f"Expected 400 after dispute, got {st_adv}"

db_state = psql_query(
    f"""
    SELECT s.status, o.status, s.dispute_reason
    FROM shipments s
    JOIN orders o ON o.id = s.order_id
    WHERE s.tracking_token = '{token}';
    """
)
print("DB shipment_status | order_status | dispute_reason:", db_state)
print("DISPUTE FLOW PASSED")