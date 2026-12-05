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


def call_post(path: str, token: str | None = None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=b"{}", headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


buyer_token = login("buyer2@example.com", "Password123!")
other_buyer_token = login("buyer@example.com", "Password123!")
farmer_token = login("farmer2@example.com", "Password123!")  # άλλαξε αν έχεις άλλο farmer login

print("1. Buyer tries to accept bid 1 -> expect 403:", call_post("/bids/1/accept", buyer_token))
print("2. Buyer tries to reject bid 1 -> expect 403:", call_post("/bids/1/reject", buyer_token))
print("3. Farmer tries to cancel bid 1 -> expect 403:", call_post("/bids/1/cancel", farmer_token))
print("4. Farmer rejects bid 1 -> expect 200:", call_post("/bids/1/reject", farmer_token))
print("5. Buyer cancels bid 2 -> expect 200:", call_post("/bids/2/cancel", buyer_token))