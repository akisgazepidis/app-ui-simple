import json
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
    data = json.dumps(payload).encode() if payload is not None else b"{}" if method == "POST" else None
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


buyer_token = login("buyer2@example.com", "Password123!")
farmer_token = login("farmer2@example.com", "Password123!")

# 1. Δημιουργία PENDING bid για accept
status, created_for_accept = api_req(
    "POST",
    "/batches/1/bids",
    buyer_token,
    {"quantity_kg": "150.00", "offered_price_per_kg": "2.85"},
)
print("Create bid for accept:", status, created_for_accept)
assert status in (200, 201), f"Failed to create bid: {status} {created_for_accept}"
accept_bid_id = created_for_accept["id"]

# 2. Accept PENDING bid
status, accepted = api_req("POST", f"/bids/{accept_bid_id}/accept", farmer_token)
print("Accept bid:", status, accepted)
assert status == 200 and accepted["status"] == "ACCEPTED"

# 3. Δημιουργία δεύτερου PENDING bid για cancel & έλεγχο επιστροφής ποσότητας
status, created_for_cancel = api_req(
    "POST",
    "/batches/1/bids",
    buyer_token,
    {"quantity_kg": "120.00", "offered_price_per_kg": "2.80"},
)
print("Create bid for cancel:", status, created_for_cancel)
assert status in (200, 201), f"Failed to create bid: {status} {created_for_cancel}"
cancel_bid_id = created_for_cancel["id"]

# 4. Cancel PENDING bid
status, cancelled = api_req("POST", f"/bids/{cancel_bid_id}/cancel", buyer_token)
print("Cancel bid:", status, cancelled)
assert status == 200 and cancelled["status"] == "CANCELLED"