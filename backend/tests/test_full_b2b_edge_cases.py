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


# Setup: Ensure batch 1 is OPEN with 200kg remaining (min_order_kg = 100)
psql_query("UPDATE harvest_batches SET remaining_quantity_kg = 200.00, min_order_kg = 100.00, status = 'OPEN' WHERE id = 1;")

farmer_owner_email = psql_query(
    "SELECT u.email FROM harvest_batches hb JOIN farms f ON f.id = hb.farm_id JOIN users u ON u.id = f.owner_id WHERE hb.id = 1;"
)
other_farmer_email = psql_query(
    f"SELECT email FROM users WHERE role = 'FARMER' AND email != '{farmer_owner_email}' LIMIT 1;"
)
buyer1_email = psql_query("SELECT email FROM users WHERE role = 'BUYER' ORDER BY id ASC LIMIT 1;")
buyer2_email = psql_query("SELECT email FROM users WHERE role = 'BUYER' ORDER BY id DESC LIMIT 1;")

owner_token = login(farmer_owner_email, "Password123!")
other_farmer_token = login(other_farmer_email, "Password123!") if other_farmer_email else None
buyer1_token = login(buyer1_email, "Password123!")
buyer2_token = login(buyer2_email, "Password123!")

print("--- 1. RBAC & Self-Bidding Checks ---")
st_self, res_self = api_req("POST", "/batches/1/bids", owner_token, {"quantity_kg": 100.0, "offered_price_per_kg": 3.0})
print(f"1a. Farmer self-bid: {st_self} {res_self}")
assert st_self >= 400, f"Farmer should not bid on own batch, got {st_self}"

st_b1, bid1 = api_req("POST", "/batches/1/bids", buyer1_token, {"quantity_kg": 100.0, "offered_price_per_kg": 3.0})
assert st_b1 in (200, 201), f"Failed creating bid1: {st_b1} {bid1}"

st_buyer_acc, res_buyer_acc = api_req("POST", f"/bids/{bid1['id']}/accept", buyer1_token, {})
print(f"1b. Buyer accepting own bid: {st_buyer_acc} {res_buyer_acc}")
assert st_buyer_acc == 403, f"Expected 403, got {st_buyer_acc}"

if other_farmer_token:
    st_other_acc, res_other_acc = api_req("POST", f"/bids/{bid1['id']}/accept", other_farmer_token, {})
    print(f"1c. Wrong farmer accepting bid: {st_other_acc} {res_other_acc}")
    assert st_other_acc == 403, f"Expected 403, got {st_other_acc}"

print("\n--- 2. Concurrent Double-Accept on Same Bid ---")
with ThreadPoolExecutor(max_workers=2) as pool:
    acc_results = list(pool.map(lambda _: api_req("POST", f"/bids/{bid1['id']}/accept", owner_token, {}), [1, 2]))

statuses = sorted(r[0] for r in acc_results)
print(f"2a. Concurrent accept statuses: {statuses}")
assert statuses == [200, 400], f"Expected [200, 400], got {statuses}"

rem_after_1 = float(psql_query("SELECT remaining_quantity_kg FROM harvest_batches WHERE id = 1;"))
print(f"2b. Remaining kg after double-accept attempt: {rem_after_1}")
assert abs(rem_after_1 - 100.0) < 1e-6, f"Stock deducted twice! Remaining: {rem_after_1}"

print("\n--- 3. Order Financial Math & Full Shipment Lifecycle ---")
order_row = psql_query(
    f"SELECT id, quantity_kg, unit_price_per_kg, subtotal_amount, commission_amount, shipping_amount, total_amount FROM orders WHERE bid_id = {bid1['id']};"
)
oid, qty_s, unit_s, sub_s, comm_s, ship_s, tot_s = [float(x) for x in order_row.split("|")]
oid = int(oid)
assert abs((qty_s * unit_s) - sub_s) < 1e-2, f"Subtotal mismatch: {qty_s}*{unit_s} != {sub_s}"
assert abs((sub_s + comm_s + ship_s) - tot_s) < 1e-2, f"Total mismatch: {sub_s}+{comm_s}+{ship_s} != {tot_s}"
print(f"3a. Order {oid} financials verified: subtotal={sub_s}, total={tot_s}")

shipment_token = psql_query(f"SELECT tracking_token FROM shipments WHERE order_id = {oid};")

# Illegal skip: PENDING_DROPOFF -> DELIVERED
st_skip, res_skip = api_req("PATCH", f"/shipments/{shipment_token}/status", owner_token, {"status": "DELIVERED"})
if st_skip == 405:  # In case endpoint uses POST instead of PATCH
    st_skip, res_skip = api_req("POST", f"/shipments/{shipment_token}/status", owner_token, {"status": "DELIVERED"})
print(f"3b. Illegal status jump (PENDING -> DELIVERED): {st_skip} {res_skip}")
assert st_skip == 400, f"Expected 400 on illegal jump, got {st_skip}"

# Valid transitions
method = "POST" if st_skip == 405 else "PATCH"
for next_status, actor_token in [
    ("DROPPED_OFF", owner_token),
    ("OUT_FOR_DELIVERY", owner_token),
    ("DELIVERED", buyer1_token),
]:
    st_t, res_t = api_req(method, f"/shipments/{shipment_token}/status", actor_token, {"status": next_status})
    if st_t == 405:
        method = "POST"
        st_t, res_t = api_req(method, f"/shipments/{shipment_token}/status", actor_token, {"status": next_status})
    print(f"3c. Transition to {next_status}: {st_t}")
    assert st_t == 200, f"Failed transition to {next_status}: {st_t} {res_t}"

print("\nALL B2B EDGE CASES PASSED")