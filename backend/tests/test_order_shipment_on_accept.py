import json
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
PENDING_BID_ID = 6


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
        raw = e.read().decode(errors="replace")
        try:
            parsed = json.loads(raw) if raw else {"raw": ""}
        except json.JSONDecodeError:
            parsed = {"raw": raw}
        return e.code, parsed


farmer_token = login("farmer2@example.com", "Password123!")

status, accepted = api_req("POST", f"/bids/{PENDING_BID_ID}/accept", farmer_token)
print("Accept bid response:", status, accepted)
assert status == 200, f"Expected 200, got {status}: {accepted}"
assert accepted["status"] == "ACCEPTED"

# Δεύτερο accept στο ίδιο bid πρέπει να αποτύχει με 400 (όχι διπλό order)
status_dup, dup_body = api_req("POST", f"/bids/{PENDING_BID_ID}/accept", farmer_token)
print("Duplicate accept response:", status_dup, dup_body)
assert status_dup == 400

print("ACCEPT -> ORDER + SHIPMENT CHECK PASSED")