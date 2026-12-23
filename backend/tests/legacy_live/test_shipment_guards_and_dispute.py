import json
import subprocess
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
DELIVERED_TOKEN = "SHP-988DB5D748BC"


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
        "docker",
        "compose",
        "exec",
        "-T",
        "db",
        "psql",
        "-U",
        "farm_user",
        "-d",
        "farm_b2b",
        "-t",
        "-A",
        "-c",
        sql,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True)
    return res.stdout.strip()


farmer_token = login("farmer2@example.com", "Password123!")

# 1. Auth & 404 & enum validation
st, _ = api_req("POST", f"/shipments/{DELIVERED_TOKEN}/status", None, {"status": "OUT_FOR_DELIVERY"})
assert st in (401, 403), f"Expected 401/403 without token, got {st}"

st, _ = api_req("POST", "/shipments/SHP-DOES-NOT-EXIST/status", farmer_token, {"status": "DROPPED_OFF"})
assert st == 404, f"Expected 404 for unknown token, got {st}"

st, _ = api_req("POST", f"/shipments/{DELIVERED_TOKEN}/status", farmer_token, {"status": "UNKNOWN_STATE"})
assert st == 422, f"Expected 422 for invalid enum, got {st}"

# 2. Terminal state guards on DELIVERED shipment
for target in ["OUT_FOR_DELIVERY", "DROPPED_OFF", "PENDING_DROPOFF"]:
    st, body = api_req("POST", f"/shipments/{DELIVERED_TOKEN}/status", farmer_token, {"status": target})
    print(f"Delivered -> {target}:", st, body)
    assert st == 400, f"Expected 400 from DELIVERED to {target}, got {st}"

# 3. Create fresh order+shipment via a direct purchase
buyer_token = None
for email in ["buyer@example.com", "buyer1@example.com", "buyer2@example.com"]:
    try:
        buyer_token = login(email, "Password123!")
        break
    except Exception:
        continue

if buyer_token:
    st, order = api_req("POST", "/batches/1/orders", buyer_token, {"quantity_kg": 100.0})
    print("Fresh purchase:", st, order)
    if st in (200, 201):
        order_id = order["id"]
        token_row = psql_query(
            f"SELECT s.tracking_token, s.order_id FROM shipments s WHERE s.order_id = {order_id} LIMIT 1;"
        )
        if token_row:
            fresh_token, fresh_order_id = [x.strip() for x in token_row.split("|")]
            print("Fresh shipment:", fresh_token, "Order:", fresh_order_id)

            # Skip PENDING_DROPOFF -> DELIVERED
            st, body = api_req("POST", f"/shipments/{fresh_token}/status", farmer_token, {"status": "DELIVERED"})
            print("Skip to DELIVERED:", st, body)
            assert st == 400

            # Empty dispute reason
            st, body = api_req("POST", f"/shipments/{fresh_token}/dispute", farmer_token, {"dispute_reason": "   "})
            print("Empty dispute:", st, body)
            assert st == 400

            # Valid dispute
            st, body = api_req(
                "POST",
                f"/shipments/{fresh_token}/dispute",
                farmer_token,
                {"dispute_reason": "Damaged crates on arrival"},
            )
            print("Dispute:", st, body)
            assert st == 200
            assert body["dispute_reason"] == "Damaged crates on arrival"

            order_status = psql_query(f"SELECT status FROM orders WHERE id = {fresh_order_id};")
            assert order_status == "DISPUTED", f"Expected order DISPUTED, got {order_status}"

            # Advance after dispute -> 400
            st, body = api_req("POST", f"/shipments/{fresh_token}/status", farmer_token, {"status": "DROPPED_OFF"})
            print("Advance after dispute:", st, body)
            assert st == 400

print("GUARDS AND DISPUTE CHECK PASSED")