import json
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
BATCH_ID = 1
PENDING_BID_TO_REJECT = 3  # 300.00 kg στο batch 1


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

# Ελέγχουμε τρέχον remaining_quantity_kg του batch
status, batch = api_req("GET", f"/batches/{BATCH_ID}")
assert status == 200, f"Failed to fetch batch: {status} {batch}"
remaining = batch["remaining_quantity_kg"]
print(f"Initial batch {BATCH_ID}: status={batch['status']}, remaining={remaining}")

# 1. Bid για όλη την εναπομείνασα ποσότητα -> SOLD_OUT
status, full_bid = api_req(
    "POST",
    f"/batches/{BATCH_ID}/bids",
    buyer_token,
    {"quantity_kg": str(remaining), "offered_price_per_kg": "2.90"},
)
print("Full quantity bid:", status, full_bid)
assert status == 201, f"Expected 201, got {status}: {full_bid}"

status, batch_after_full = api_req("GET", f"/batches/{BATCH_ID}")
print("Batch after full bid:", batch_after_full["status"], batch_after_full["remaining_quantity_kg"])
assert batch_after_full["status"] == "SOLD_OUT"
assert float(batch_after_full["remaining_quantity_kg"]) == 0.0

# 2. Νέο bid σε SOLD_OUT batch -> 400
status, blocked_bid = api_req(
    "POST",
    f"/batches/{BATCH_ID}/bids",
    buyer_token,
    {"quantity_kg": "100.00", "offered_price_per_kg": "2.95"},
)
print("Bid while SOLD_OUT:", status, blocked_bid)
assert status == 400, f"Expected 400 while SOLD_OUT, got {status}: {blocked_bid}"

# 3. Reject PENDING bid -> επιστροφή κιλών & επαναφορά σε OPEN
status, rejected = api_req("POST", f"/bids/{PENDING_BID_TO_REJECT}/reject", farmer_token)
print("Reject PENDING bid:", status, rejected)
assert status == 200 and rejected["status"] == "REJECTED"

status, batch_after_reject = api_req("GET", f"/batches/{BATCH_ID}")
print("Batch after reject:", batch_after_reject["status"], batch_after_reject["remaining_quantity_kg"])
assert batch_after_reject["status"] == "OPEN"
assert float(batch_after_reject["remaining_quantity_kg"]) == float(rejected["quantity_kg"])

print("ALL SOLD_OUT -> OPEN CHECKS PASSED")