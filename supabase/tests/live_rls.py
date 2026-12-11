"""End-to-end RLS check through the REAL local Supabase (GoTrue login + PostgREST), not a stub.
Needs `npx supabase start`. Uses the local stack's public demo anon key (same for every local install).
Run: python supabase/tests/live_rls.py
"""
import json
import secrets
import urllib.error
import urllib.request

URL = "http://127.0.0.1:54321"
ANON = ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9."
        "CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0")


def call(method, path, token=None, body=None):
    h = {"apikey": ANON, "Content-Type": "application/json", "Prefer": "return=representation",
         "Authorization": f"Bearer {token or ANON}"}
    req = urllib.request.Request(URL + path, json.dumps(body).encode() if body is not None else None, h, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def signup(name):
    s, j = call("POST", "/auth/v1/signup", body={"email": f"{name}-{secrets.token_hex(4)}@test.local",
                                                 "password": secrets.token_urlsafe(16), "data": {"name": name}})
    assert s == 200 and j.get("access_token"), (s, j)
    return j["access_token"], j["user"]["id"]


(ta, a), (tb, b), (tc, c), (td, d) = (signup(n) for n in ("shruti", "shubham", "shrutika", "outsider"))

s, prof = call("GET", "/rest/v1/profiles?select=name", ta)
assert prof == [{"name": "shruti"}], "signup trigger made the profile; user sees only own profile"

s, room = call("POST", "/rest/v1/rooms", ta, {})
assert s == 201, (s, room)
rid = room[0]["id"]
for tok, uid in ((ta, a), (tb, b), (tc, c)):
    assert call("POST", "/rest/v1/room_members", tok, {"room_id": rid, "user_id": uid})[0] == 201
s, _ = call("POST", "/rest/v1/room_members", td, {"room_id": rid, "user_id": a})
assert s in (401, 403), "cannot add someone else to a room"

for tok, budget in ((ta, 450), (tb, 520)):
    assert call("POST", "/rest/v1/private_prefs", tok, {"room_id": rid, "budget": budget, "food": "veg", "mood": "food"})[0] == 201
assert call("POST", "/rest/v1/rpc/room_budget_range", tb, {"rid": rid})[1] is None, "hidden with 2 people"
assert call("POST", "/rest/v1/private_prefs", tc, {"room_id": rid, "budget": 600, "food": "any", "mood": "chill"})[0] == 201

s, rows = call("GET", "/rest/v1/private_prefs?select=budget", tb)
assert rows == [{"budget": 520}], f"B must see only own budget, got {rows}"
assert call("POST", "/rest/v1/rpc/room_budget_range", tb, {"rid": rid})[1] == [400, 500]

assert call("GET", "/rest/v1/private_prefs?select=budget", td)[1] == []
assert call("GET", f"/rest/v1/rooms?id=eq.{rid}", td)[1] == [], "outsider cannot see the room"
assert call("POST", "/rest/v1/rpc/room_budget_range", td, {"rid": rid})[1] is None
assert call("GET", "/rest/v1/private_prefs?select=budget", None)[1] == [], "anonymous sees nothing"
s, _ = call("POST", "/rest/v1/private_prefs", td, {"room_id": rid, "budget": 1, "food": "any", "mood": "food"})
assert s in (401, 403), "outsider cannot write prefs into the room"

s, _ = call("PATCH", f"/rest/v1/profiles?id=eq.{c}", tc, {"is_admin": True})
assert s in (401, 403), "cannot self-promote to admin"
s, grp = call("POST", "/rest/v1/groups", ta, {"name": "hostel tab"})
assert s == 201, (s, grp)
gid = grp[0]["id"]
for tok, uid in ((ta, a), (tb, b)):
    assert call("POST", "/rest/v1/group_members", tok, {"group_id": gid, "user_id": uid})[0] == 201
assert call("POST", "/rest/v1/expenses", tb, {"group_id": gid, "amount": 400, "description": "dinner"})[0] == 201
assert len(call("GET", "/rest/v1/expenses", ta)[1]) == 1, "group member sees the expense"
assert call("GET", "/rest/v1/expenses", tc)[1] == [], "non-member sees no expenses"

s, places = call("GET", "/rest/v1/places?select=name", None)
assert len(places) == 25, "seed places are public"
print("LIVE RLS CHECKS PASSED (real Supabase auth + REST)")
