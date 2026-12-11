"""Demo / manual-test helper: adds friends to an outing on the LOCAL stack so one person can test the group flow.

  python supabase/tests/demo_friends.py join <room_id>   # 2 friends join and enter budgets (520, 600)
  python supabase/tests/demo_friends.py vote <room_id>   # they rank the shortlist (reverse order, then as listed)
During an active outing (friend 1 = Shubham, 2 = Shrutika):
  python supabase/tests/demo_friends.py share <room_id> <1|2> <lat> <lng>   # turn on buddy sharing at a position
  python supabase/tests/demo_friends.py sos <room_id> <1|2>                 # raise an SOS (at FC Road)
  python supabase/tests/demo_friends.py back <room_id> <1|2>                # "I'm back"
  python supabase/tests/demo_friends.py pay <room_id> <1|2> <amount>        # says "I've paid" the organiser (pending)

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
elif action in ("share", "sos", "back", "pay"):
    tok = json.loads(STATE.read_text())[int(sys.argv[3]) - 1]
    uid = call("GET", "/auth/v1/user", tok)[1]["id"]
    me = f"room_id=eq.{rid}&user_id=eq.{uid}"
    if action == "share":
        lat, lng = sys.argv[4], sys.argv[5]
        assert call("PATCH", f"/rest/v1/room_members?{me}", tok, {"shares_location": True})[0] == 200
        pos = f"SRID=4326;POINT({lng} {lat})"
        s, j = call("POST", "/rest/v1/locations", tok, {"room_id": rid, "pos": pos})
        if s == 409:  # already sharing: move the existing position
            s, j = call("PATCH", f"/rest/v1/locations?{me}", tok, {"pos": pos, "at": "now"})
        assert s in (200, 201), (s, j)
    elif action == "sos":
        s, j = call("POST", "/rest/v1/sos_alerts", tok, {"room_id": rid, "pos": "SRID=4326;POINT(73.841 18.5236)"})
        assert s == 201, (s, j)
    elif action == "pay":
        room = call("GET", f"/rest/v1/rooms?id=eq.{rid}&select=group_id,organiser", tok)[1][0]
        s, j = call("POST", "/rest/v1/settlements", tok, {"group_id": room["group_id"], "from_user": uid,
                                                          "to_user": room["organiser"], "amount": float(sys.argv[4])})
        assert s == 201, (s, j)
    else:
        assert call("PATCH", f"/rest/v1/room_members?{me}", tok, {"checked_in_at": "now"})[0] == 200
    print(f"friend {sys.argv[3]}: {action} done")
