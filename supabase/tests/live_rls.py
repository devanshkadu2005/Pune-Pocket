"""End-to-end RLS check through the REAL local Supabase (GoTrue login + PostgREST), not a stub.
Needs `npx supabase start`. Uses the local stack's public demo anon key (same for every local install).
Run: python supabase/tests/live_rls.py
"""
from sb import call, signup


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
# money: an outing's friend group; joining the outing joins the group, nothing else does
gid = call("GET", f"/rest/v1/rooms?id=eq.{rid}&select=group_id", ta)[1][0]["group_id"]
assert call("POST", "/rest/v1/group_members", td, {"group_id": gid, "user_id": d})[0] in (401, 403), "no joining a group by id"
assert call("POST", "/rest/v1/expenses", tb, {"group_id": gid, "amount": 400})[0] in (401, 403), "expenses only via add_expense"
s, j = call("POST", "/rest/v1/rpc/add_expense", tb, {"p_group": gid, "p_room": rid, "p_amount": 400, "p_description": "dinner",
    "p_category": "food", "p_people": {b: {"paid": 400, "share": 200}, a: {"share": 200}}})
assert s == 200, (s, j)
s, j = call("POST", "/rest/v1/rpc/add_expense", td, {"p_group": gid, "p_room": None, "p_amount": 1, "p_description": "x",
    "p_category": "food", "p_people": {d: {"paid": 1, "share": 1}}})
assert s in (401, 403), ("outsider cannot add expenses", s, j)
assert len(call("GET", "/rest/v1/expenses", ta)[1]) == 1, "group member sees the expense"
assert call("GET", "/rest/v1/expenses", td)[1] == [], "non-member sees no expenses"

# voting: organiser opens it; any member may close once the deadline has passed
s, r2 = call("POST", "/rest/v1/rooms", ta, {"title": "deadline test"})
r2 = r2[0]["id"]
for tok, uid in ((ta, a), (tb, b)):
    assert call("POST", "/rest/v1/room_members", tok, {"room_id": r2, "user_id": uid})[0] == 201
assert call("PATCH", f"/rest/v1/rooms?id=eq.{r2}", tb, {"status": "voting"})[1] == [], "non-organiser cannot open voting"
assert call("PATCH", f"/rest/v1/rooms?id=eq.{r2}", ta,
            {"status": "voting", "shortlist": [1, 2], "vote_deadline": "2000-01-01T00:00:00Z"})[0] == 200
assert call("POST", "/rest/v1/votes", tb, {"room_id": r2, "ranking": [2, 1]})[0] == 201
s, w = call("POST", "/rest/v1/rpc/close_vote", tb, {"rid": r2})
assert s == 200 and w == 2, ("member may close after deadline", s, w)

# planner: group prefs are combined (never one person's row), the organiser saves the plan, members read it
s, gp = call("POST", "/rest/v1/rpc/room_group_prefs", tb, {"rid": rid})
assert s == 200 and gp[0]["budget"] == 400 and gp[0]["food"] == "veg" and gp[0]["people"] == 3, gp
assert call("POST", "/rest/v1/rpc/room_group_prefs", td, {"rid": rid})[1] == [], "outsider gets no group prefs"
assert call("POST", "/rest/v1/plans", tb, {"room_id": rid, "stops": []})[0] in (401, 403), "member cannot save the plan"
assert call("POST", "/rest/v1/plans", ta, {"room_id": rid, "stops": [], "summary": {"home_at": 1221}})[0] == 201
assert call("GET", f"/rest/v1/plans?room_id=eq.{rid}&select=summary", tc)[1] == [{"summary": {"home_at": 1221}}]
assert call("GET", "/rest/v1/plans", td)[1] == [], "outsider cannot read the plan"

s, places = call("GET", "/rest/v1/places?select=name", None)
assert len(places) == 25, "seed places are public"
print("LIVE RLS CHECKS PASSED (real Supabase auth + REST)")
