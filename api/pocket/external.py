"""Outside services. Only this server calls them, so keys never reach a phone. Each takes an injectable
fetch function so tests run offline, and each returns None (never raises) when the service is down."""
from functools import lru_cache

import logging

import httpx

PUNE = (18.52, 73.85)
RAIN_PROB, RAIN_MM = 50, 0.5   # an hour counts as rainy at >=50% chance or >=0.5 mm forecast


def _get_json(url, params, timeout=8):
    r = httpx.get(url, params=params, timeout=timeout)
    r.raise_for_status()
    return r.json()


def rain_expected(date: str, start_min: float, end_min: float, fetch=_get_json) -> bool | None:
    """F11: Open-Meteo hourly forecast for Pune on `date` (YYYY-MM-DD); any rainy hour in the outing window."""
    try:
        j = fetch("https://api.open-meteo.com/v1/forecast", {
            "latitude": PUNE[0], "longitude": PUNE[1], "hourly": "precipitation_probability,precipitation",
            "timezone": "Asia/Kolkata", "start_date": date, "end_date": date})
        h = j["hourly"]
    except Exception:
        return None
    first, last = int(start_min // 60), int(min(end_min, 1439) // 60)
    for t, p, mm in zip(h["time"], h["precipitation_probability"], h["precipitation"]):
        if first <= int(t[11:13]) <= last and ((p or 0) >= RAIN_PROB or (mm or 0) >= RAIN_MM):
            return True
    return False


# api.openrouteservice.org was retired on 2026-11-24 (410 Gone); HeiGIT moved it here.
ORS_ISOCHRONES = "https://api.heigit.org/openrouteservice/v2/isochrones/driving-car"


def _post_ors(url, body, key, timeout=15):
    r = httpx.post(url, json=body, headers={"Authorization": key}, timeout=timeout)
    r.raise_for_status()
    return r.json()


@lru_cache(maxsize=256)
def _isochrone_cached(lat, lng, minutes, key):
    return _post_ors(ORS_ISOCHRONES,
                     {"locations": [[lng, lat]], "range": [minutes * 60], "range_type": "time"}, key)


def isochrone(lat: float, lng: float, minutes: float, key: str | None, post=None):
    """F7: GeoJSON polygon of everywhere reachable by road within `minutes`, or None without a key / on error.
    Cached per ~100 m and 5-minute step, so a busy demo doesn't burn the free daily quota."""
    if not key or minutes <= 0:
        return None
    lat, lng, m = round(lat, 3), round(lng, 3), max(5, int(minutes // 5 * 5))
    try:
        if post:
            return post(ORS_ISOCHRONES,
                        {"locations": [[lng, lat]], "range": [m * 60], "range_type": "time"}, key)
        return _isochrone_cached(lat, lng, m, key)
    except Exception as e:   # the map falls back to an estimated circle; say why (never the key)
        body = e.response.text[:200] if isinstance(e, httpx.HTTPStatusError) else ""
        logging.getLogger("uvicorn.error").warning("ORS isochrone failed: %s %s", type(e).__name__, body)
        return None
