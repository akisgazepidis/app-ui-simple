import json
import subprocess
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://localhost:8000"
DELIVERED_TOKEN = "SHP-988DB5D748BC"
DISPUTED_TOKEN = "SHP-C02F776851F8"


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


def psql_query(sql: str) -> str:
    cmd = [
        "docker", "compose", "exec", "-T", "db",
        "psql", "-U", "farm_user", "-d", "farm_b2b",
        "-t", "-A", "-c", sql,
    ]
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.strip()


def get_unrelated_user_token() -> str | None:
    rows = psql_query("SELECT email FROM users WHERE email NOT IN ('farmer2@example.com', 'buyer@example.com', 'buyer1@example.com', 'buyer2@example.com') LIMIT 3;")
    for email in rows.splitlines():
        email = email.strip()
        if not email:
            continue
        try:
            return login(email, "Password123!")
        except Exception:
            continue
    # Try registering a fresh outsider user if /auth/register exists
    st, _ = api_req(
        "POST",
        "/auth/register",
        None,
        {"email": "outsider_test@example.com", "password": "Password123!", "role": "BUYER", "full_name": "Outsider"},
    )
    if st in (200, 201):
        return login("outsider_test@example.com", "Password123!")
    return None


farmer_token = login("farmer2@example.com", "Password123!")
outsider_token = get_unrelated_user_token()

# 1. Duplicate dispute on already DISPUTED order
st, body = api_req(
    "POST",
    f"/shipments/{DISPUTED_TOKEN}/dispute",
    farmer_token,
    {"dispute_reason": "Second dispute overwrite attempt"},
)
print("1. Duplicate dispute:", st, body)
assert st == 400, f"Expected 400 on duplicate dispute, got {st}: {body}"

# 2. Dispute on already DELIVERED order
st, body = api_req(
    "POST",
    f"/shipments/{DELIVERED_TOKEN}/dispute",
    farmer_token,
    {"dispute_reason": "Dispute after delivery"},
)
print("2. Dispute on DELIVERED:", st, body)
assert st == 400, f"Expected 400 on dispute after DELIVERED, got {st}: {body}"

# 3. IDOR / Outsider access check
if outsider_token:
    st_s, body_s = api_req(
        "POST",
        f"/shipments/{DISPUTED_TOKEN}/status",
        outsider_token,
        {"status": "DROPPED_OFF"},
    )
    print("3a. Outsider status update:", st_s, body_s)
    assert st_s == 403, f"SECURITY BUG: Outsider got {st_s} instead of 403 on /status"

    st_d, body_d = api_req(
        "POST",
        f"/shipments/{DISPUTED_TOKEN}/dispute",
        outsider_token,
        {"dispute_reason": "Outsider fake dispute"},
    )
    print("3b. Outsider dispute:", st_d, body_d)
    assert st_d == 403, f"SECURITY BUG: Outsider got {st_d} instead of 403 on /dispute"
else:
    print("3. Skipped outsider test (could not obtain 3rd user token)")

print("AUTH & EDGE DISPUTES PASSED")