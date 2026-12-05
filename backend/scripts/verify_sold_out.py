import json
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
req = urllib.request.Request(
    BASE + "/auth/login",
    data=urllib.parse.urlencode({"username": "buyer2@example.com", "password": "Password123!"}).encode(),
    headers={"Content-Type": "application/x-www-form-urlencoded"},
)
with urllib.request.urlopen(req) as r:
    token = json.loads(r.read().decode())["access_token"]

bid_req = urllib.request.Request(
    BASE + "/batches/1/bids",
    data=json.dumps({"quantity_kg": 300, "offered_price_per_kg": 3.00}).encode(),
    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
)
try:
    with urllib.request.urlopen(bid_req) as r:
        print(r.status, r.read().decode())
except urllib.error.HTTPError as e:
    print(e.code, e.read().decode())