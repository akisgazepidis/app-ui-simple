import json
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
BATCH_ID = 1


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
    data = json.dumps(payload).encode() if payload is not None else b"{}" if method == "POST" else None
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


buyer_token = login("buyer2@example.com", "Password123!")
farmer_token = login("farmer2@example.com", "Password123!")

status, batch = api_req("GET", f"/batches/{BATCH_ID}")
assert status == 200
print("Batch before validation checks:", batch["status"], "remaining:", batch["remaining_quantity_kg"])

# 1. Μη BUYER ρόλος -> 403
st, body = api_req(
    "POST", f"/batches/{BATCH_ID}/bids", farmer_token, {"quantity_kg": "100.00", "offered_price_per_kg": "3.00"}
)
print("Non-buyer role:", st, body)
assert st == 403

# 2. quantity_kg < min_order_kg -> 400
st, body = api_req(
    "POST", f"/batches/{BATCH_ID}/bids", buyer_token, {"quantity_kg": "50.00", "offered_price_per_kg": "3.00"}
)
print("Below min_order_kg:", st, body)
assert st == 400

# 3. quantity_kg > remaining_quantity_kg -> 400
st, body = api_req(
    "POST", f"/batches/{BATCH_ID}/bids", buyer_token, {"quantity_kg": "350.00", "offered_price_per_kg": "3.00"}
)
print("Above remaining_quantity_kg:", st, body)
assert st == 400

# 4. offered_price_per_kg < starting_price_per_kg -> 400
st, body = api_req(
    "POST", f"/batches/{BATCH_ID}/bids", buyer_token, {"quantity_kg": "100.00", "offered_price_per_kg": "0.10"}
)
print("Below starting_price_per_kg:", st, body)
assert st == 400

# 5. Ανύπαρκτο batch_id -> 404
st, body = api_req(
    "POST", "/batches/999999/bids", buyer_token, {"quantity_kg": "100.00", "offered_price_per_kg": "3.00"}
)
print("Non-existent batch:", st, body)
assert st == 404

# Επιβεβαίωση ότι το batch δεν άλλαξε ποσότητα από αποτυχημένα bids
st_after, batch_after = api_req("GET", f"/batches/{BATCH_ID}")
assert st_after == 200
assert batch_after["remaining_quantity_kg"] == batch["remaining_quantity_kg"]

print("ALL VALIDATION CHECKS PASSED")