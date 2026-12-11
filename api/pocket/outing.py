"""F7 curfew map and the full evening plan (F8 itinerary + F9 transport + F10 vehicle split + F11 rain).

Times are minutes after midnight on the outing date. A place: {id, name, lat, lng, tags, price_min,
stay_min?, hours: [{weekday (0 = Sunday), opens "HH:MM", closes "HH:MM"}]}.
Where collected data is missing (fares, travel times, hours, prices) the plan still runs on labelled
estimates, and every such shortcut is listed in `warnings` so the app can show it.
"""
from datetime import date as Date

from pocket import external, geo, planner, transport
from pocket.data import fare_models, metro, travel_ranges

BUFFER = 15
STAY_BY_TAG = {"food": 60, "shopping": 60, "sightseeing": 60, "chill": 45}
NEARBY_CANDIDATES = 7       # winner + the 7 places nearest it go to the exact planner (it caps at 8)
NIGHT_FROM = 21 * 60
SLOWER_OK, SLACK_MIN = 1.25, 5   # accept a cheaper option if it is at most 25% + 5 min slower than the fastest


def _mins(t: str) -> int:
    h, m = t.split(":")[:2]
    return int(h) * 60 + int(m)


RAIN_OUTDOOR_VALUE = 0.5


def is_outdoor(p) -> bool:
    # ponytail: "sightseeing and nothing else" stands in for outdoor; add an `indoor` column when places are verified.
    return set(p.get("tags", ())) == {"sightseeing"}


def stay_of(p) -> int:
    return p.get("stay_min") or max((STAY_BY_TAG.get(t, 45) for t in p.get("tags", ())), default=45)


def window(p, weekday: int):
    """(opens, closes, verified). Unverified hours are treated as open all evening, and flagged."""
    h = next((h for h in p.get("hours", ()) if h["weekday"] == weekday), None)
    if not h:
        return 0, 48 * 60, False
    o, c = _mins(h["opens"]), _mins(h["closes"])
    return o, c + 1440 if c <= o else c, True


def _metro_leg(a, b, met):
    stations, edges, slabs = met
    near = lambda pt: min(stations, key=lambda s: geo.km(pt, stations[s]))  # noqa: E731
    s1, s2 = near(a), near(b)
    route = s1 != s2 and transport.metro_route(edges, s1, s2)
    if not route:
        return None
    minutes, km, _, _ = route
    return {"access_km": geo.road_km(a, stations[s1]), "egress_km": geo.road_km(stations[s2], b),
            "minutes": minutes, "fare": transport.metro_fare(km, slabs), "from": s1, "to": s2}


def leg(a, b, people, models, rain, night, walk_km, met):
    """Cheapest way for the whole group to go from a to b that isn't much slower than the fastest way."""
    d = geo.road_km(a, b)
    m = _metro_leg(a, b, met) if met else None
    # ponytail: buses are left out until pmpml_buses.csv says which places a bus actually reaches.
    road = {k: v for k, v in models.items() if k != "bus"}
    opts = transport.group_options(people, d, road, rain, night, m, walk_limit_km=walk_km)
    for o in opts:
        o["minutes"] += geo.PICKUP_WAIT_MIN if o["mode"] == "ride" else 0
    fastest = min(o["minutes"] for o in opts)
    best = next(o for o in opts if o["minutes"] <= fastest * SLOWER_OK + SLACK_MIN)  # opts are cheapest-first
    out = {**best, "km": round(d, 2), "minutes": round(best["minutes"], 1)}
    if best["mode"] == "metro":
        out["stations"] = [m["from"], m["to"]]
    return out


def home_times(p, depart_min, ranges, fallback_min):
    """(typical there, worst-case back) from the team's Google Maps ranges when collected, else estimate."""
    r = ranges.get(p["name"].strip().lower())
    if r:
        lo, hi = r[min(r, key=lambda slot: abs(slot * 60 - depart_min))]
        return (lo + hi) / 2, hi, True
    return fallback_min, fallback_min * geo.P90_MARGIN, False


def curfew_map(origin, places, now_min, curfew_min, stay=90, people=4, rain=False, ors_key=None):
    models, _ = fare_models()
    ranges = travel_ranges()
    one_way = transport.one_way_limit(curfew_min - now_min, BUFFER, stay)
    there, back, info = {}, {}, {}
    for p in places:
        lg = leg(origin, (p["lat"], p["lng"]), people, models, rain, now_min >= NIGHT_FROM, 1.0, metro())
        there[p["id"]], back[p["id"]], measured = home_times(p, now_min, ranges, lg["minutes"])
        info[p["id"]] = {"id": p["id"], "there_min": round(there[p["id"]]), "back_min": round(back[p["id"]]), "measured": measured}
    fits = {p["id"] for p in planner.reachable([{**p, "stay": stay} for p in places], there, back, now_min, curfew_min, BUFFER)}
    poly = external.isochrone(origin[0], origin[1], one_way, ors_key)
    zone = ({"type": "polygon", "geojson": poly} if poly else
            {"type": "circle", "center": origin, "radius_km": round(geo.zone_radius_km(one_way, models["auto"]["kmph"]), 2)})
    return {"one_way_minutes": one_way, "zone": zone, "estimated_zone": poly is None,
            "places": [{**info[p["id"]], "fits": p["id"] in fits} for p in places]}


def plan_outing(origin, places, winner_id, people, budget, date, start_min, curfew_min, food="any", moods=(),
                walk_limit_m=None, rain=None, fetch_rain=external.rain_expected):
    warnings = []
    models, source = fare_models()
    if any(s == "placeholder" for v, s in source.items() if v in ("bike", "auto", "cab")):
        warnings.append("Fares use placeholder rates until the team's fare quotes are collected.")
    if rain is None:
        rain = fetch_rain(date, start_min, curfew_min)
        if rain is None:
            warnings.append("Weather forecast unavailable; planned as dry.")
            rain = False
    deadline = curfew_min - BUFFER - (transport.RAIN_LEAVE_EARLIER_MIN if rain else 0)
    weekday = (Date.fromisoformat(date).weekday() + 1) % 7
    walk_km = (walk_limit_m or 1000) / 1000
    met, ranges = metro(), travel_ranges()
    by_id = {p["id"]: p for p in places}
    if winner_id not in by_id:
        raise ValueError("winner is not in the place list")
    win = by_id[winner_id]
    nearest = sorted((p for p in places if p["id"] != winner_id),
                     key=lambda p: geo.km((win["lat"], win["lng"]), (p["lat"], p["lng"])))[:NEARBY_CANDIDATES]
    cands = [win, *nearest]

    pts = {"home": origin, **{p["id"]: (p["lat"], p["lng"]) for p in cands}}
    legs, travel, measured = {}, {k: {} for k in pts}, True
    for a in pts:
        for b in pts:
            if a == b:
                continue
            night = (deadline if b == "home" else start_min) >= NIGHT_FROM
            legs[a, b] = leg(pts[a], pts[b], people, models, rain, night, walk_km, met)
            travel[a][b] = legs[a, b]["minutes"]
    for p in cands:  # trips to/from the hostel: team's measured ranges where they exist
        there, back, m = home_times(p, start_min, ranges, legs["home", p["id"]]["minutes"])
        travel["home"][p["id"]], travel[p["id"]]["home"] = there, back
        measured &= m
    if not measured:
        warnings.append("Travel times are estimates from distance until the team's Google Maps times are collected.")

    hours_ok = True
    plist = []
    for p in cands:
        o, c, verified = window(p, weekday)
        hours_ok &= verified
        plist.append({"id": p["id"], "value": RAIN_OUTDOOR_VALUE if rain and is_outdoor(p) else 1, "stay": stay_of(p), "cost": p.get("price_min") or 0,
                      "opens": o, "closes": c, "tags": p.get("tags", []), "walk_m": 0})
    if not hours_ok:
        warnings.append("Some opening hours are not verified; those places are assumed open.")
    if any(p.get("price_min") is None for p in cands):
        warnings.append("Some places have no price yet; they are counted as free.")

    # ponytail: transport is charged up front as a home->winner->home round trip; good enough while
    # stops cluster near the winner. Fold transport into the planner's cost if plans start to sprawl.
    ride_pp = legs["home", winner_id]["per_person"] + legs[winner_id, "home"]["per_person"]
    stops, home_at = planner.plan(plist, travel, budget - ride_pp, start_min, deadline, food, moods,
                                  walk_limit_m, required=[winner_id])
    if not stops:
        return {"stops": [], "legs": [], "rain": rain, "warnings": warnings,
                "problem": f"{win['name']} doesn't fit before curfew on this budget. Try an earlier start or a late pass."}

    log: list = []
    planner.simulate(stops, travel, start_min, deadline, log=log)
    order = ["home", *(s["id"] for s in stops), "home"]
    route_legs = [{"from": a, "to": b, **legs[a, b], "minutes": round(travel[a][b], 1)} for a, b in zip(order, order[1:])]
    last = stops[-1]["id"]
    return {
        "stops": [{"id": i, "name": by_id[i]["name"], "arrive": round(arr), "leave": round(lv)} for i, arr, lv in log],
        "legs": route_legs,
        "leave_by": round(deadline - travel[last]["home"]),
        "home_at": round(home_at),
        "curfew": curfew_min,
        "cost_per_person": round(sum(p["cost"] for p in stops) + sum(lg["per_person"] for lg in route_legs)),
        "rain": rain,
        "warnings": warnings,
    }


def guardian(here, hostel, now_min, curfew_min, place_name=None, people=4, rain=False):
    """F15 from where the group is now: typical and 1-in-10 worst trip home, the latest safe leave time,
    and the chance of missing curfew if they leave now. `place_name` (the plan's stop) unlocks the team's
    measured times when the group is at a known place rather than sharing a live position."""
    models, _ = fare_models()
    lg = leg(here, hostel, people, models, rain, now_min >= NIGHT_FROM, 1.0, metro())
    typical, p90, measured = home_times({"name": place_name or ""}, now_min, travel_ranges(), lg["minutes"])
    if measured and rain:
        typical, p90 = typical * transport.RAIN_SLOWDOWN, p90 * transport.RAIN_SLOWDOWN
    left = curfew_min - now_min
    risk, level = transport.range_risk(typical, p90, left)
    return {"typical_min": round(typical), "p90_min": round(p90), "minutes_left": round(left),
            "leave_by": round(curfew_min - BUFFER - p90 - (transport.RAIN_LEAVE_EARLIER_MIN if rain else 0)),
            "risk": round(risk, 3), "level": level, "measured": measured,
            "mode": lg["mode"], "mix": lg.get("mix"), "km": lg["km"]}
