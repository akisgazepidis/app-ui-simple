import json
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"

def post_form(path, data):
    req = urllib.request.Request(
        BASE + path,
        data=urllib.parse.urlencode(data).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read().decode())

def post_json(path, payload, token):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
    )
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

token = post_form("/auth/login", {"username": "buyer2@example.com", "password": "Password123!"})["access_token"]
status, body = post_json("/batches/1/bids", {"quantity_kg": 200, "offered_price_per_kg": 2.80}, token)
print("Status:", status)
print("Body:", body)