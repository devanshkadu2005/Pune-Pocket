"""F9 fare model + transport engine, travel-time ranges, F15 late risk, F7 curfew zone, F11 rain."""
import heapq
from statistics import NormalDist

import numpy as np

from pocket.group import vehicle_mix

# ponytail: fixed rain handling until monsoon data exists (plan: "cautious fixed time penalty").
RAIN_SLOWDOWN = 1.25   # road trips take 25% longer in rain
RAIN_LEAVE_EARLIER_MIN = 10
WALK_KMPH = 4.5


def fit_fare(km: list[float], fare: list[float]) -> tuple[float, float]:
    """Least-squares line: fare = base + rate * km. Returns (base, rate)."""
    rate, base = np.polyfit(km, fare, 1)
    return float(base), float(rate)


def predict_fare(base: float, rate: float, km: float, multiplier: float = 1.0) -> float:
    return (base + rate * km) * multiplier


def fare_multiplier(base: float, rate: float, km: list[float], prices: list[float]) -> float:
    """How much more night (or rainy) quotes cost than the daytime line, on average."""
    return float(np.mean([p / predict_fare(base, rate, k) for k, p in zip(km, prices)]))


def plan_times(minutes: list[float]) -> tuple[float, float]:
    """(median for going out, 90th percentile for the return)."""
    return float(np.median(minutes)), float(np.percentile(minutes, 90))


def risk_level(r: float) -> str:
    return "green" if r < 0.10 else "amber" if r < 0.30 else "red"


def late_risk(trip_minutes: list[float], minutes_left: float) -> tuple[float, str]:
    """Share of past trips longer than time left; green <10%, amber <30%, else red."""
    r = sum(t > minutes_left for t in trip_minutes) / len(trip_minutes)
    return r, risk_level(r)


def range_risk(typical: float, p90: float, minutes_left: float) -> tuple[float, str]:
    """Late risk when only a (typical, 1-in-10 worst) range is known, not individual trips.
    ponytail: assumes trip times are roughly normal around the typical time; use late_risk once trips are logged."""
    sigma = max((p90 - typical) / NormalDist().inv_cdf(0.9), 0.5)
    r = 1 - NormalDist(typical, sigma).cdf(minutes_left)
    return r, risk_level(r)


def one_way_limit(minutes_to_curfew: float, buffer: float, stay: float) -> float:
    """Isochrone radius in minutes: half the spare time each way (0 means nowhere reachable)."""
    return max(0.0, (minutes_to_curfew - buffer - stay) / 2)


def metro_route(edges, a, b, change_penalty=5.0):
    """Dijkstra over (station, line). edges: (from, to, line, minutes, km), used both ways.
    Changing line costs change_penalty minutes. Returns (minutes, km, stations, changes) or None."""
    adj: dict[str, list] = {}
    for u, v, line, mins, km in edges:
        adj.setdefault(u, []).append((v, line, mins, km))
        adj.setdefault(v, []).append((u, line, mins, km))
    pq = [(0.0, 0.0, 0, a, None, (a,))]
    seen = set()
    while pq:
        t, km, ch, s, line, path = heapq.heappop(pq)
        if s == b:
            return t, km, list(path), ch
        if (s, line) in seen:
            continue
        seen.add((s, line))
        for v, l2, mins, k in adj.get(s, ()):
            switch = line is not None and l2 != line
            heapq.heappush(pq, (t + mins + change_penalty * switch, km + k, ch + switch, v, l2, path + (v,)))
    return None


def metro_fare(km: float, slabs: list[tuple[float, float]]) -> float:
    """slabs: [(up_to_km, fare)] sorted; from the official fare chart."""
    return next(f for limit, f in slabs if km <= limit)


def road_minutes(km: float, kmph: float, rain: bool) -> float:
    return km / kmph * 60 * (RAIN_SLOWDOWN if rain else 1)


def group_options(people, km, models, rain=False, night=False, metro=None, walk_limit_km=1.5):
    """Compare ways for the whole group to make one trip. Cheapest first.

    models: {vehicle: {"base", "rate", "kmph", "night_mult"}} for bike/auto/cab (+ optional "bus": {"fare", "kmph"}).
    metro: {"access_km", "egress_km", "minutes", "fare"} for the station-to-station leg, or None.
    Bike taxis are dropped in rain (slow and surge-prone). Returns [{mode, total, per_person, minutes, mix?}].
    """
    road = {v: m for v, m in models.items() if v in ("bike", "auto", "cab") and not (rain and v == "bike")}
    leg_cost = {v: predict_fare(m["base"], m["rate"], km, m.get("night_mult", 1) if night else 1) for v, m in road.items()}
    out = []
    mix = vehicle_mix(people, leg_cost)
    if mix:
        total = sum(n * leg_cost[v] for v, n in mix.items() if n)
        slowest_kmph = min(road[v]["kmph"] for v, n in mix.items() if n)  # group arrives with its slowest vehicle
        out.append({"mode": "ride", "mix": mix, "total": total, "minutes": road_minutes(km, slowest_kmph, rain)})
    if km <= walk_limit_km:
        out.append({"mode": "walk", "total": 0.0, "minutes": km / WALK_KMPH * 60})
    if "bus" in models:
        out.append({"mode": "bus", "total": models["bus"]["fare"] * people,
                    "minutes": road_minutes(km, models["bus"]["kmph"], rain)})
    if metro:
        total, minutes = metro["fare"] * people, metro["minutes"]
        for leg in ("access_km", "egress_km"):
            d = metro[leg]
            if d <= walk_limit_km:
                minutes += d / WALK_KMPH * 60
            else:
                sub = group_options(people, d, models, rain, night, None, walk_limit_km=0)
                minutes += sub[0]["minutes"]
                total += sub[0]["total"]
        out.append({"mode": "metro", "total": total, "minutes": minutes})
    for o in out:
        o["per_person"] = round(o["total"] / people, 2)
    return sorted(out, key=lambda o: (o["total"], o["minutes"]))
