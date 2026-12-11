"""F28 weekly retraining: clean the logged trips, refit each place's trip-home time range and a fare correction per
vehicle, and store them in model_params. Run by .github/workflows/retrain.yml every Monday, or `python -m pocket.retrain`.
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Nothing is fitted until a place or vehicle has MIN_TRIPS clean trips."""
import os
import statistics

import httpx

from pocket.learn import clean_trips

MIN_TRIPS = 5


def fit(trips: list[dict]) -> tuple[dict, dict, int]:
    """(ranges {place: {hour: [p10, p90]}}, fare_factor {vehicle: median actual/predicted}, clean trip count)."""
    ok = clean_trips([t for t in trips if t.get("km") and t.get("minutes")])
    by_place: dict[str, list[dict]] = {}
    for t in ok:
        by_place.setdefault(t["route"].removesuffix(" → hostel").strip().lower(), []).append(t)
    ranges = {}
    for place, ts in by_place.items():
        if len(ts) >= MIN_TRIPS:
            q = statistics.quantiles([float(t["minutes"]) for t in ts], n=10, method="inclusive")  # stay within what was seen
            hour = int(statistics.median(t["depart_hour"] for t in ts))
            ranges[place] = {str(hour): [round(q[0], 1), round(q[-1], 1)]}
    ratios: dict[str, list[float]] = {}
    for t in ok:
        if t.get("fare") and t.get("predicted_fare"):
            ratios.setdefault(t["vehicle"], []).append(float(t["fare"]) / float(t["predicted_fare"]))
    factor = {v: round(statistics.median(r), 3) for v, r in ratios.items() if len(r) >= MIN_TRIPS}
    return ranges, factor, len(ok)


def main() -> None:
    url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    h = {"apikey": key, "Authorization": f"Bearer {key}"}
    trips = httpx.get(f"{url}/rest/v1/trips?select=route,vehicle,km,fare,minutes,predicted_fare,depart_hour", headers=h, timeout=30)
    trips.raise_for_status()
    ranges, factor, n = fit(trips.json())
    rows = [{"name": "travel_ranges", "params": ranges, "n": n}, {"name": "fare_factor", "params": factor, "n": n}]
    r = httpx.post(f"{url}/rest/v1/model_params?on_conflict=name", headers={**h, "Prefer": "resolution=merge-duplicates"},
                   json=[{**x, "trained_at": "now()"} for x in rows], timeout=30)
    r.raise_for_status()
    print(f"retrained on {n} clean trips: {len(ranges)} place ranges, fare factors {factor or 'none yet'}")


if __name__ == "__main__":
    main()
