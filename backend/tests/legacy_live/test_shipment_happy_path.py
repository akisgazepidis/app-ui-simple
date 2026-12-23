import json
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
TRACKING_TOKEN = "SHP-988DB5D748BC"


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


token = login("farmer2@example.com", "Password123!")

# 1) PENDING_DROPOFF -> DROPPED_OFF
st, body = api_req(
    "POST",
    f"/shipments/{TRACKING_TOKEN}/status",
    token,
    {"status": "DROPPED_OFF", "dropoff_photo_url": "https://example.com/dropoff.jpg"},
)
print("1. DROPPED_OFF:", st, body)
assert st == 200
assert body["status"] == "DROPPED_OFF"
assert body["dropoff_scanned_at"] is not None
assert body["dropoff_photo_url"] == "https://example.com/dropoff.jpg"

# 2) DROPPED_OFF -> OUT_FOR_DELIVERY
st, body = api_req(
    "POST",
    f"/shipments/{TRACKING_TOKEN}/status",
    token,
    {"status": "OUT_FOR_DELIVERY"},
)
print("2. OUT_FOR_DELIVERY:", st, body)
assert st == 200
assert body["status"] == "OUT_FOR_DELIVERY"

# 3) OUT_FOR_DELIVERY -> DELIVERED
st, body = api_req(
    "POST",
    f"/shipments/{TRACKING_TOKEN}/status",
    token,
    {"status": "DELIVERED", "delivery_photo_url": "https://example.com/delivery.jpg"},
)
print("3. DELIVERED:", st, body)
assert st == 200
assert body["status"] == "DELIVERED"
assert body["delivery_scanned_at"] is not None
assert body["delivery_photo_url"] == "https://example.com/delivery.jpg"

print("SHIPMENT HAPPY PATH PASSED")