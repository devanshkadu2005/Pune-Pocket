"""Break tests: try to get past the rules the way a curious or hostile student would, against the REAL local stack
(Supabase + the API on :8000). Each method is a different kind of attack. Run: python supabase/tests/break_test.py [round]
Round 1 = methods 1-7, round 2 = 8-14 plus a heavy-load re-run of 1-7. Prints every finding; exits 1 if any."""
import base64
import concurrent.futures as cf
import hashlib
import hmac
import json
import math
import random
import sys
import time
import urllib.error
import urllib.request

from sb import ANON, URL, call, signup

API = "http://127.0.0.1:8000"
FINDINGS: list[str] = []
POOL = cf.ThreadPoolExecutor(64)


def check(ok, what):
    if not ok:
        FINDINGS.append(what)
        print("  FINDING:", what)


def api(path, body=None, token=None, raw=None, method="POST"):
    h = {"Content-Type": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(API + path, data, h, method=method)
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read(), time.time() - t
    except urllib.error.HTTPError as e:
        return e.code, e.read(), time.time() - t
    except Exception as e:  # noqa: BLE001 timeouts, resets
        return 599, str(e).encode(), time.time() - t


def outing(n=3):
    """A room with n members (first is organiser) and its money group. Returns (rid, gid, [(token, uid)])."""
    people = [signup(f"p{i}") for i in range(n)]
    rid = call("POST", "/rest/v1/rooms", people[0][0], {})[1][0]["id"]
    for tok, uid in people:
        call("POST", "/rest/v1/room_members", tok, {"room_id": rid, "user_id": uid})
    gid = call("GET", f"/rest/v1/rooms?id=eq.{rid}&select=group_id", people[0][0])[1][0]["group_id"]
    return rid, gid, people


def expense(tok, gid, rid, amount, people, items=None, client_id=None):
    body = {"p_group": gid, "p_room": rid, "p_amount": amount, "p_description": "x", "p_category": "food",
            "p_people": people, "p_items": items or []}
    if client_id:
        body["p_client_id"] = client_id
    return call("POST", "/rest/v1/rpc/add_expense", tok, body)


# ---------- 1. permission matrix: every table x every verb x anon / stranger ----------
TABLES = ("alerts_sent bill_item_claims bill_items crowd_reports events expense_shares expenses fare_quotes group_members "
          "groups hostels locations model_params place_hours places plans private_prefs profiles push_subscriptions reviews "
          "room_members rooms settlements sos_alerts trips votes").split()
PUBLIC_READ = {"events", "hostels", "model_params", "place_hours", "places", "fare_quotes"}
RPCS = {"room_member_names": {"rid": None}, "room_budget_range": {"rid": None}, "room_vote_totals": {"rid": None},
        "room_ballot_count": {"rid": None}, "room_group_prefs": {"rid": None}, "group_balances": {"gid": None},
        "close_vote": {"rid": None}, "valid_ballot": {"rid": None, "ranking": [1, 2]}}


def m1_permission_matrix(load=1):
    rid, gid, people = outing(3)
    tok = people[0][0]
    call("POST", "/rest/v1/private_prefs", tok, {"room_id": rid, "budget": 777, "food": "veg", "mood": "food"})
    expense(tok, gid, rid, 300, {people[0][1]: {"paid": 300, "share": 100}, people[1][1]: {"paid": 0, "share": 100},
                                  people[2][1]: {"paid": 0, "share": 100}})
    call("POST", "/rest/v1/sos_alerts", tok, {"room_id": rid, "lat": 18.5, "lng": 73.8})
    stranger, _ = signup("stranger")
    markers = [rid, gid] + [u for _, u in people]     # anything that belongs to the outing
    leaks = lambda rows: isinstance(rows, list) and any(m in json.dumps(rows) for m in markers)  # noqa: E731
    for who, t in (("anon", None), ("stranger", stranger)):
        for tb in TABLES:
            s, rows = call("GET", f"/rest/v1/{tb}?select=*&limit=1000", t)
            if tb not in PUBLIC_READ:
                check(s >= 400 or not leaks(rows), f"{who} can read the outing's {tb}: {str(rows)[:120]}")
            s, _ = call("POST", f"/rest/v1/{tb}", t, {})
            check(s >= 400 or tb in ("rooms", "crowd_reports") and who == "stranger", f"{who} can insert into {tb} ({s})")
            s, rows = call("PATCH", f"/rest/v1/{tb}?id=not.is.null", t, {"id": None})
            check(s >= 400 or not leaks(rows), f"{who} can update the outing's {tb}")
            s, rows = call("DELETE", f"/rest/v1/{tb}?id=not.is.null", t)
            check(s >= 400 or not leaks(rows), f"{who} can delete the outing's {tb}: {str(rows)[:80]}")
        for fn, args in RPCS.items():
            a = {k: (rid if k == "rid" else gid if k == "gid" else v) for k, v in args.items()}
            s, out = call("POST", f"/rest/v1/rpc/{fn}", t, a)
            leaked = s < 400 and out not in (None, [], False, {}) and not (fn == "valid_ballot")
            check(not leaked, f"{who} gets data from {fn}: {str(out)[:120]}")
    s, rows = call("DELETE", "/rest/v1/profiles?id=not.is.null", stranger)
    check(s >= 400 or rows == [], "a user can delete their own profile and leave a broken login")
    check(call("GET", f"/rest/v1/rooms?id=eq.{rid}", tok)[1], "the outing disappeared after the stranger's attempts")
    # a member still can't read another member's private budget or change others' rows
    s, rows = call("GET", "/rest/v1/private_prefs?select=budget", people[1][0])
    check(all(r["budget"] != 777 for r in rows or []), "member reads organiser's budget")
    s, rows = call("PATCH", f"/rest/v1/profiles?id=eq.{people[0][1]}", people[1][0], {"name": "hacked"})
    check(s >= 400 or rows == [], "member renames another member")
    s, rows = call("PATCH", f"/rest/v1/rooms?id=eq.{rid}", people[1][0], {"curfew": "23:59"})
    check(s >= 400 or rows == [], "non-organiser changes the curfew")


# ---------- 2. API input fuzzing: no 5xx, no hangs, nothing echoed back raw ----------
NASTY = [None, {}, [], "", "A" * 100_000, -1, 0, 1e308, -1e308, 2**63, "1; drop table rooms", {"__proto__": 1},
         [[[[[[[[[[[]]]]]]]]]]], "<script>alert(1)</script>", "\u0000", "١٢٣", True]


def m2_api_fuzz(load=1):
    paths = ["/vehicle-mix", "/late-risk", "/curfew-zone", "/settle", "/plan", "/reachable", "/transport-options",
             "/curfew-map", "/plan-outing", "/guardian", "/picks", "/account/delete", "/alerts/run"]
    rng = random.Random(1)
    jobs = []
    for p in paths:
        for v in NASTY:
            jobs.append((p, json.dumps(v).encode() if v is not None else b"null"))
        jobs.append((p, b"{not json"))
        jobs.append((p, b'{"people": NaN, "budget": Infinity}'))
        for _ in range(8 * load):  # random shapes with plausible keys
            keys = ["people", "budget", "origin", "places", "minutes", "trip_minutes", "minutes_left", "balance", "winner_id",
                    "date", "start_min", "curfew_min", "km", "stops", "speeds", "room_id"]
            body = {k: rng.choice(NASTY + [rng.random() * 1e6, [rng.random()] * 3]) for k in rng.sample(keys, 5)}
            jobs.append((p, json.dumps(body, allow_nan=True).encode()))
    for (p, raw), (s, out, dt) in zip(jobs, POOL.map(lambda j: api(j[0], raw=j[1]), jobs)):
        check(s < 500 or (p == "/alerts/run" and s == 503), f"{p} -> {s} for {raw[:60]!r}: {out[:120]!r}")
        check(dt < 10, f"{p} took {dt:.1f}s for {raw[:60]!r}")
    # deep JSON (parser bomb)
    s, out, dt = api("/settle", raw=b"[" * 50_000 + b"]" * 50_000)
    check(s < 500 and dt < 5, f"deeply nested JSON -> {s} in {dt:.1f}s")
    s, out, dt = api("/settle", raw=b'{"balance": {' + b",".join(b'"u%d": 1' % i for i in range(20000)) + b"}}")
    check(s < 500 and dt < 10, f"20,000-person settle -> {s} in {dt:.1f}s")


# ---------- 3. money invariants: random expenses, balances must always add up ----------
def m3_money_invariants(load=1):
    rng = random.Random(3)
    rid, gid, people = outing(5)
    truth = {u: 0 for _, u in people}
    for _ in range(25 * load):
        amt = round(rng.uniform(1, 5000), 2)
        who = rng.sample(people, rng.randint(1, 5))
        shares = [rng.random() + 0.01 for _ in who]
        cents = [math.floor(amt * 100 * w / sum(shares)) for w in shares]
        cents[0] += round(amt * 100) - sum(cents)
        payer = rng.choice(who)
        body = {u: {"paid": amt if u == payer[1] else 0, "share": c / 100} for (_, u), c in zip(who, cents)}
        s, out = expense(payer[0], gid, rid, amt, body)
        check(s < 300, f"valid expense rejected: {out}")
        if s < 300:
            for (_, u), c in zip(who, cents):
                truth[u] += (amt if u == payer[1] else 0) - c / 100
    bal = {r["user_id"]: float(r["net"]) for r in call("POST", "/rest/v1/rpc/group_balances", people[0][0], {"gid": gid})[1]}
    check(abs(sum(bal.values())) < 0.005, f"balances don't sum to zero: {sum(bal.values())}")
    for u, v in truth.items():
        check(abs(bal.get(u, 0) - v) < 0.011, f"balance off for a member: db {bal.get(u)} vs {v:.2f}")
    s, plan, _ = api("/settle", {"balance": bal})
    pays = json.loads(plan) if s == 200 else []
    after = dict(bal)
    for p in pays if isinstance(pays, list) else pays.get("payments", []):
        a, b, x = (p["from"], p["to"], p["amount"]) if isinstance(p, dict) else p
        after[a] += x
        after[b] -= x
    check(all(abs(v) < 0.011 for v in after.values()), f"settle plan leaves money owed: {after}")
    # broken expenses must all be refused
    a, b = people[0], people[1]
    bad = [(100, {a[1]: {"paid": 100, "share": 60}, b[1]: {"paid": 0, "share": 30}}),     # shares short
           (100, {a[1]: {"paid": 90, "share": 50}, b[1]: {"paid": 0, "share": 50}}),      # paid short
           (-50, {a[1]: {"paid": -50, "share": -50}}),                                    # negative
           (0, {a[1]: {"paid": 0, "share": 0}}),
           (100, {a[1]: {"paid": 100, "share": 150}, b[1]: {"paid": 0, "share": -50}}),   # negative share
           (1e9, {a[1]: {"paid": 1e9, "share": 1e9}}),
           (100, {a[1]: {"paid": 100, "share": 50}, "00000000-0000-0000-0000-000000000001": {"paid": 0, "share": 50}})]
    for amt, ppl in bad:
        s, out = expense(a[0], gid, rid, amt, ppl)
        check(s >= 400, f"bad expense accepted: {amt} {ppl}")


# ---------- 4. races: the same action fired many times at once ----------
def m4_races(load=1):
    rid, gid, people = outing(3)
    (ta, a), (tb, b) = people[0], people[1]
    n = 30 * load
    # many crowd reports at once: the 30-minute limit must still hold
    res = list(POOL.map(lambda _: call("POST", "/rest/v1/crowd_reports", tb, {"place_id": 3, "busy": 5})[0], range(n)))
    check(sum(s < 300 for s in res) <= 1, f"rate limit raced: {sum(s < 300 for s in res)} reports accepted at once")
    # double-tap "I got it": a payment confirmed many times is still one payment
    s, pay = call("POST", "/rest/v1/settlements", tb, {"group_id": gid, "from_user": b, "to_user": a, "amount": 100})
    check(s < 300, f"settlement insert failed {pay}")
    if s < 300:
        sid = pay[0]["id"]
        list(POOL.map(lambda _: call("PATCH", f"/rest/v1/settlements?id=eq.{sid}", ta, {"paid": True}), range(n)))
        rows = call("GET", f"/rest/v1/settlements?group_id=eq.{gid}", ta)[1]
        check(len(rows) == 1 and rows[0]["paid"], f"double confirmation made {len(rows)} rows")
    # same ballot from the same person many times at once: one ballot
    call("PATCH", f"/rest/v1/rooms?id=eq.{rid}", ta, {"shortlist": [1, 2, 3], "status": "voting"})
    list(POOL.map(lambda _: call("POST", "/rest/v1/votes", tb, {"room_id": rid, "user_id": b, "ranking": [1, 2, 3]}), range(n)))
    cnt = call("POST", "/rest/v1/rpc/room_ballot_count", ta, {"rid": rid})[1]
    check(cnt == 1, f"parallel votes counted {cnt} times")
    # the same expense sent many times at once with one client id: stored once
    cid = "11111111-2222-4333-8444-%012d" % random.randint(0, 10**11)
    body = {a: {"paid": 90, "share": 45}, b: {"paid": 0, "share": 45}}
    list(POOL.map(lambda _: expense(ta, gid, rid, 90, body, client_id=cid), range(n)))
    rows = call("GET", f"/rest/v1/expenses?group_id=eq.{gid}&amount=eq.90", ta)[1]
    check(len(rows) == 1, f"one expense replayed {n} times at once was stored {len(rows)} times")
    # many people joining at once: everyone ends up in the room and the group exactly once
    joiners = [signup(f"j{i}") for i in range(10 * load)]
    list(POOL.map(lambda p: call("POST", "/rest/v1/room_members", p[0], {"room_id": rid, "user_id": p[1]}), joiners))
    names = call("POST", "/rest/v1/rpc/room_member_names", ta, {"rid": rid})[1]
    check(len(names) == 3 + len(joiners), f"parallel joins: {len(names)} members, expected {3 + len(joiners)}")


# ---------- 5. injection: SQL in filters and arguments, scripts in stored text, formulas in CSV ----------
def m5_injection(load=1):
    rid, gid, people = outing(2)
    t = people[0][0]
    for q in ("/rest/v1/places?name=eq.x'%20or%20'1'='1", "/rest/v1/places?select=*,profiles(*)",
              "/rest/v1/places?select=name,private_prefs(budget)", "/rest/v1/rooms?select=*,private_prefs(*)",
              "/rest/v1/places?order=name;drop%20table%20places", "/rest/v1/rpc/room_budget_range?rid=1%27%20or%201=1--"):
        s, out = call("GET", q, t)
        check(not (s < 300 and isinstance(out, list) and any("budget" in json.dumps(r) for r in out)), f"filter injection leaked data: {q}")
    s, out = call("POST", "/rest/v1/rpc/room_budget_range", t, {"rid": "x' or 1=1 --"})
    check(s >= 400, "rpc accepted a non-uuid")
    xss = '<img src=x onerror="window.__pwned=1">'
    s, _ = call("PATCH", f"/rest/v1/profiles?id=eq.{people[0][1]}", t, {"name": xss})
    s2, _ = call("PATCH", f"/rest/v1/rooms?id=eq.{rid}", t, {"title": xss})
    check(True, "")
    print("  stored XSS probe in a name and an outing title: checked in the browser step")
    s, out = call("POST", "/rest/v1/events", t, {"title": "x", "url": "javascript:alert(1)", "starts_at": "2030-01-01T10:00:00Z"})
    check(s >= 400, "non-admin created an event (with a javascript: link)")
    s, out = call("PATCH", f"/rest/v1/profiles?id=eq.{people[0][1]}", t, {"upi_id": "a@b&am=99999&pa=evil@upi"})
    check(s >= 400, "UPI id with extra payment parameters accepted")
    s, out = call("PATCH", f"/rest/v1/profiles?id=eq.{people[0][1]}", t, {"name": "x" * 5000})
    check(s >= 400, "5,000-character name accepted")


# ---------- 6. tokens: forged, unsigned, expired, wrong role; secrets in the web bundle ----------
def b64(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()


def jwt(payload, secret=b"wrong-secret", alg="HS256"):
    head = b64({"alg": alg, "typ": "JWT"}) + "." + b64(payload)
    sig = "" if alg == "none" else base64.urlsafe_b64encode(hmac.new(secret, head.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    return head + "." + sig


def m6_tokens(load=1):
    rid, gid, people = outing(2)
    tok, uid = people[0]
    now = int(time.time())
    base = {"sub": uid, "role": "authenticated", "aud": "authenticated", "exp": now + 3600}
    forged = {"wrong key": jwt(base), "alg none": jwt(base, alg="none"),
              "service role, wrong key": jwt({**base, "role": "service_role"}),
              "expired (real key unknown, so wrong key)": jwt({**base, "exp": now - 10})}
    head, body, sig = tok.split(".")
    claims = json.loads(base64.urlsafe_b64decode(body + "=="))
    forged["real token, payload swapped to service_role"] = head + "." + b64({**claims, "role": "service_role"}) + "." + sig
    forged["real token, payload swapped to another user"] = head + "." + b64({**claims, "sub": people[1][1]}) + "." + sig
    forged["real token, signature cut"] = head + "." + body + "."
    for name, f in forged.items():
        s, out = call("GET", "/rest/v1/private_prefs?select=*", f)
        check(s in (401, 403), f"REST accepted a forged token ({name}): {s}")
        s, out, _ = api("/account/delete", {}, f)
        check(s in (401, 403), f"API accepted a forged token ({name}) on /account/delete: {s}")
        s, out, _ = api("/picks", {}, f)
        check(s in (401, 403), f"API accepted a forged token ({name}) on /picks: {s}")
    # the alert runner is open on purpose (the SOS button pokes it; it only sends alerts already due, each once),
    # so the thing to check is that hammering it does nothing
    outs = list(POOL.map(lambda _: api("/alerts/run", {}), range(20)))
    check(sum(b'"sent"' in o[1] for o in outs) <= 1, "alert runner ran more than once in a burst")
    import glob
    for f in glob.glob("web/dist/assets/*.js"):
        txt = open(f, encoding="utf-8", errors="ignore").read()
        check("service_role" not in txt and "SERVICE_ROLE" not in txt, f"service key name in the web bundle: {f}")
        check("VAPID_PRIVATE" not in txt, f"push private key in the web bundle: {f}")


# ---------- 7. state and replay: deleted users, stale ids, impossible sequences ----------
def m7_state(load=1):
    rid, gid, people = outing(3)
    (ta, a), (tb, b), (tc, c) = people
    # pay yourself / pay a stranger / pay zero / pay a fortune
    for body, why in (({"from_user": b, "to_user": b, "amount": 10}, "pay yourself"),
                      ({"from_user": b, "to_user": "00000000-0000-0000-0000-000000000009", "amount": 10}, "pay a stranger"),
                      ({"from_user": b, "to_user": a, "amount": 0}, "pay ₹0"),
                      ({"from_user": b, "to_user": a, "amount": -5}, "pay a negative amount"),
                      ({"from_user": b, "to_user": a, "amount": 1e12}, "pay ₹1,000,000,000,000"),
                      ({"from_user": a, "to_user": c, "amount": 10}, "record a payment between two other people"),
                      ({"from_user": b, "to_user": a, "amount": 10, "paid": True}, "mark your own payment received")):
        s, _ = call("POST", "/rest/v1/settlements", tb, {"group_id": gid, **body})
        check(s >= 400, f"settlement allowed: {why}")
    # an expense for a group I'm not in / a room in another group
    rid2, gid2, people2 = outing(2)
    s, _ = expense(ta, gid2, rid2, 10, {a: {"paid": 10, "share": 10}})
    check(s >= 400, "expense added to someone else's group")
    s, _ = expense(ta, gid, rid2, 10, {a: {"paid": 10, "share": 10}})
    check(s >= 400, "expense tied to a room of another group")
    # leaving and coming back: checked in before leaving, checking in twice
    s, _ = call("PATCH", f"/rest/v1/room_members?room_id=eq.{rid}&user_id=eq.{c}", tc,
                {"checked_in_at": "2030-01-01T00:00:00Z", "left_at": "2030-01-01T01:00:00Z"})
    rows = call("GET", f"/rest/v1/trips?select=minutes", ta)[1]
    check(not rows, "a trip with check-in before leaving was logged")
    # change room after joining: members can't move themselves into another room or rewrite their join time
    s, rows = call("PATCH", f"/rest/v1/room_members?room_id=eq.{rid}&user_id=eq.{c}", tc, {"room_id": rid2})
    check(s >= 400 or rows == [], "member moved their membership into another room")
    # delete an account that still owes: refused; after settling: allowed, history keeps "Deleted user"
    expense(ta, gid, rid, 60, {a: {"paid": 60, "share": 30}, c: {"paid": 0, "share": 30}})
    s, out, _ = api("/account/delete", {}, tc)
    check(s == 409, f"account with an open balance was deleted ({s})")
    call("POST", "/rest/v1/settlements", tc, {"group_id": gid, "from_user": c, "to_user": a, "amount": 30})
    sid = call("GET", f"/rest/v1/settlements?from_user=eq.{c}&amount=eq.30", ta)[1][0]["id"]
    call("PATCH", f"/rest/v1/settlements?id=eq.{sid}", ta, {"paid": True})
    s, out, _ = api("/account/delete", {}, tc)
    check(s == 200, f"settled account could not be deleted ({s} {out[:100]!r})")
    s, _ = call("GET", "/rest/v1/profiles?select=*", tc)
    check(s in (401, 403) or _ == [], "deleted user's token still reads data")
    names = [r["name"] for r in call("POST", "/rest/v1/rpc/group_balances", ta, {"gid": gid})[1]]
    check("Deleted user" in names or len(names) == 2, f"group history broken after deletion: {names}")


ROUND1 = [m1_permission_matrix, m2_api_fuzz, m3_money_invariants, m4_races, m5_injection, m6_tokens, m7_state]

if __name__ == "__main__":
    rnd = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    methods = ROUND1 if rnd == 1 else ROUND1 + ROUND2  # noqa: F821  (round 2 appended below when written)
    for m in methods:
        t = time.time()
        print(f"{m.__name__} ...")
        try:
            m(1 if rnd == 1 else 5)
        except Exception as e:  # noqa: BLE001
            check(False, f"{m.__name__} crashed: {type(e).__name__}: {e}")
        print(f"  done in {time.time() - t:.1f}s")
    print(f"\n{len(FINDINGS)} findings" + ("" if not FINDINGS else ":\n- " + "\n- ".join(FINDINGS)))
    sys.exit(1 if FINDINGS else 0)
