from concurrent.futures import ThreadPoolExecutor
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

st, batch_before = api_req("GET", f"/batches/{BATCH_ID}")
assert st == 200
remaining_before = float(batch_before["remaining_quantity_kg"])
print(f"Batch before race: status={batch_before['status']}, remaining={remaining_before}")
assert remaining_before >= 300.0

# Δύο ταυτόχρονα bids των 200.00 kg (σύνολο 400.00 kg > 300.00 kg διαθέσιμα)
requests_spec = [
    ("buyer2", buyer2_token, {"quantity_kg": "200.00", "offered_price_per_kg": "3.00"}),
    ("buyer1", buyer1_token, {"quantity_kg": "200.00", "offered_price_per_kg": "3.00"}),
]


def submit_bid(item):
    label, tok, payload = item
    code, body = api_req("POST", f"/batches/{BATCH_ID}/bids", tok, payload)
    return label, tok, code, body


with ThreadPoolExecutor(max_workers=2) as pool:
    results = list(pool.map(submit_bid, requests_spec))

for label, _, code, body in results:
    print(f"Result [{label}]: status={code} body={body}")

created = [r for r in results if r[2] == 201]
rejected = [r for r in results if r[2] == 400]

assert len(created) == 1, f"Expected exactly 1 created bid (201), got: {results}"
assert len(rejected) == 1, f"Expected exactly 1 rejected bid (400), got: {results}"

st, batch_after = api_req("GET", f"/batches/{BATCH_ID}")
assert st == 200
expected_remaining = remaining_before - 200.0
print(f"Batch right after race: status={batch_after['status']}, remaining={batch_after['remaining_quantity_kg']}")
assert float(batch_after["remaining_quantity_kg"]) == expected_remaining

# Καθαρισμός του bid που πέρασε (cancel από τον buyer που το δημιούργησε)
_, winner_token, _, winner_body = created[0]
winner_bid_id = winner_body["id"]
st_cancel, cancelled = api_req("POST", f"/bids/{winner_bid_id}/cancel", winner_token)
assert st_cancel == 200 and cancelled["status"] == "CANCELLED"

st_final, batch_final = api_req("GET", f"/batches/{BATCH_ID}")
assert st_final == 200
assert float(batch_final["remaining_quantity_kg"]) == remaining_before
print(f"Batch after cleanup: status={batch_final['status']}, remaining={batch_final['remaining_quantity_kg']}")

print("ALL CONCURRENCY CHECKS PASSED")