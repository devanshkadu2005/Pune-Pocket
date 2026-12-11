"""Demo / manual-test helper: adds friends to an outing on the LOCAL stack so one person can test the group flow.

  python supabase/tests/demo_friends.py join <room_id>   # 2 friends join and enter budgets (520, 600)
  python supabase/tests/demo_friends.py vote <room_id>   # they rank the shortlist (reverse order, then as listed)

Friend tokens are kept in supabase/.temp/demo_friends.json (gitignored) between the two steps.
"""
import json
import pathlib
import sys

from sb import call, signup

STATE = pathlib.Path(__file__).resolve().parent.parent / ".temp" / "demo_friends.json"
action, rid = sys.argv[1], sys.argv[2]

if action == "join":
    friends = []
    for name, budget, food, mood in (("Shubham", 520, "veg", "chill"), ("Shrutika", 600, "any", "food")):
        tok, uid = signup(name)
        assert call("POST", "/rest/v1/room_members", tok, {"room_id": rid, "user_id": uid})[0] == 201
        assert call("POST", "/rest/v1/private_prefs", tok, {"room_id": rid, "budget": budget, "food": food, "mood": mood})[0] == 201
        friends.append(tok)
    STATE.parent.mkdir(exist_ok=True)
    STATE.write_text(json.dumps(friends))
    print("2 friends joined and saved budgets")
elif action == "vote":
    friends = json.loads(STATE.read_text())
    s, room = call("GET", f"/rest/v1/rooms?id=eq.{rid}&select=shortlist", friends[0])
    shortlist = room[0]["shortlist"]
    for tok, ranking in zip(friends, (shortlist[::-1], shortlist)):
        s, j = call("POST", "/rest/v1/votes?on_conflict=room_id,user_id", tok, {"room_id": rid, "ranking": ranking})
        assert s == 201, (s, j)
    print("2 friends voted")
