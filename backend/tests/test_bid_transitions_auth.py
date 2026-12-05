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


buyer2_token = login("buyer2@example.com", "Password123!")
buyer1_token = login("buyer@example.com", "Password123!")
farmer2_token = login("farmer2@example.com", "Password123!")
farmer1_token = login("farmer@example.com", "Password123!")

# 1. Δεύτερο accept σε ήδη ACCEPTED bid (id=4) -> 400
st, body = api_req("POST", "/bids/4/accept", farmer2_token)
print("Re-accept ACCEPTED bid 4:", st, body)
assert st == 400

# 2. Δεύτερο reject σε ήδη REJECTED bid (id=3) -> 400
st, body = api_req("POST", "/bids/3/reject", farmer2_token)
print("Re-reject REJECTED bid 3:", st, body)
assert st == 400

# 3. Δεύτερο cancel σε ήδη CANCELLED bid (id=5) -> 400
st, body = api_req("POST", "/bids/5/cancel", buyer2_token)
print("Re-cancel CANCELLED bid 5:", st, body)
assert st == 400

# Δημιουργία ενός προσωρινού PENDING bid (100.00 kg) από buyer2 για auth checks
st, temp_bid = api_req(
    "POST", f"/batches/{BATCH_ID}/bids", buyer2_token, {"quantity_kg": "100.00", "offered_price_per_kg": "3.00"}
)
assert st == 201, f"Failed to create temp bid: {st} {temp_bid}"
temp_bid_id = temp_bid["id"]
print("Created temp PENDING bid:", temp_bid_id)

# 4. Cancel από άλλον buyer (buyer1) -> 403
st, body = api_req("POST", f"/bids/{temp_bid_id}/cancel", buyer1_token)
print("Cancel by non-owner buyer:", st, body)
assert st == 403

# 5. Accept από μη ιδιοκτήτη batch (farmer1) -> 403
st, body = api_req("POST", f"/bids/{temp_bid_id}/accept", farmer1_token)
print("Accept by non-owner farmer:", st, body)
assert st == 403

# Καθαρισμός του temp bid με cancel από τον πραγματικό buyer2
st, cancelled = api_req("POST", f"/bids/{temp_bid_id}/cancel", buyer2_token)
assert st == 200 and cancelled["status"] == "CANCELLED"
print("Cleaned up temp bid:", temp_bid_id)

print("ALL TRANSITIONS & AUTH CHECKS PASSED")