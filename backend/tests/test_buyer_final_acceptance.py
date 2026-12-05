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

# 2. Move shipment to DELIVERED
for next_status, actor in [
    ("DROPPED_OFF", farmer_token),
    ("OUT_FOR_DELIVERY", farmer_token),
    ("DELIVERED", buyer_token),
]:
    st, body = api_req("POST", f"/shipments/{token}/status", actor, {"status": next_status})
    assert st == 200, f"Failed {next_status}: {st} {body}"

# 3. Farmer should not accept delivery on behalf of buyer
st_f_acc, res_f_acc = api_req("POST", f"/shipments/{token}/status", farmer_token, {"status": "ACCEPTED"})
print(f"Farmer attempting ACCEPTED: {st_f_acc} {res_f_acc}")
assert st_f_acc in (400, 403), f"Expected 400/403 for farmer accepting delivery, got {st_f_acc}"

# 4. Buyer final acceptance
st_fin, res_fin = api_req("POST", f"/shipments/{token}/status", buyer_token, {"status": "ACCEPTED"})
print(f"Buyer ACCEPTED: {st_fin} {res_fin}")
assert st_fin == 200, f"Buyer ACCEPTED failed: {st_fin} {res_fin}"

db_state = psql_query(
    f"""
    SELECT s.status, o.status
    FROM shipments s
    JOIN orders o ON o.id = s.order_id
    WHERE s.tracking_token = '{token}';
    """
)
print("DB shipment_status | order_status:", db_state)
print("BUYER FINAL ACCEPTANCE PASSED")