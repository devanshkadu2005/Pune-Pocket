"""F8 itinerary (orienteering with time windows) + F3 preference filter + F7 place check.

Times are minutes after midnight. A place: {id, value, stay, cost, opens, closes, tags, walk_m?}.
Exact search: every subset of up to 4 stops in every order. With <=8 candidates that is ~2,000 routes,
so the answer is the true best for those candidates, not a heuristic.
ponytail: candidates are capped at the 8 best by value per minute; past that, exact search grows fast.
Swap in OR-Tools if the place list per outing ever needs more than 8 candidates.
"""
from itertools import permutations

MAX_CANDIDATES = 8


def matches_prefs(place, food="any", walk_limit_m=None):
    """Food places must suit the strictest eater (jain implies veg); too-far walks are dropped."""
    tags = set(place.get("tags", ()))
    if "food" in tags and food == "veg" and not tags & {"veg", "jain"}:
        return False
    if "food" in tags and food == "jain" and "jain" not in tags:
        return False
    return walk_limit_m is None or place.get("walk_m", 0) <= walk_limit_m


def score(place, moods=()):
    """Base value, 1.5x for each member mood the place matches (capped at 2x)."""
    hits = sum(m in place.get("tags", ()) for m in moods)
    return place["value"] * min(2.0, 1 + 0.5 * hits)


def simulate(order, travel, start, deadline, home="home", log=None):
    """Walk the route; wait if a place isn't open yet. Returns arrival-home time, or None if any window
    or the deadline is broken. Pass a list as `log` to get (id, arrive, leave) per stop."""
    t, cur = start, home
    for p in order:
        t = max(t + travel[cur][p["id"]], p["opens"])
        if log is not None:
            log.append((p["id"], t, t + p["stay"]))
        t += p["stay"]
        if t > p["closes"]:
            return None
        cur = p["id"]
    t += travel[cur][home]
    return t if t <= deadline else None


def plan(places, travel, budget, start, deadline, food="any", moods=(), walk_limit_m=None, max_stops=4, required=()):
    """Best route by (total score, then cheaper, then earlier home). Returns (stops, home_time).
    `required`: place ids every route must include (the group's voted winner)."""
    required = set(required)
    cands = [p for p in places if p["id"] in required or (matches_prefs(p, food, walk_limit_m) and p["cost"] <= budget)]
    cands.sort(key=lambda p: (p["id"] not in required, -score(p, moods) / (p["stay"] + travel["home"][p["id"]])))
    cands = cands[:MAX_CANDIDATES]
    best, best_key, best_home = [], (0, 0, 0), None
    for k in range(1, min(max_stops, len(cands)) + 1):
        for order in permutations(cands, k):
            if not required <= {p["id"] for p in order}:
                continue
            cost = sum(p["cost"] for p in order)
            if cost > budget:
                continue
            home = simulate(order, travel, start, deadline)
            if home is None:
                continue
            key = (sum(score(p, moods) for p in order), -cost, -home)
            if key > best_key:
                best, best_key, best_home = list(order), key, home
    return best, best_home


def reachable(places, there_min, back_p90_min, now, curfew, buffer=15):
    """F7 second step: after the isochrone, keep places where typical trip there + stay + worst-case
    return + buffer still lands before curfew. there/back are {place_id: minutes}."""
    return [p for p in places
            if p["id"] in there_min and p["id"] in back_p90_min
            and now + there_min[p["id"]] + p["stay"] + back_p90_min[p["id"]] + buffer <= curfew]
