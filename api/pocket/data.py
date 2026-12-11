"""Load the team's collected data (data/*.csv). Every loader falls back cleanly when a sheet is still empty,
and says so, so the app can label estimates as estimates."""
import csv
import json
import os
import time
from functools import lru_cache
from pathlib import Path

import httpx

from pocket.transport import fare_multiplier, fit_fare

DATA = Path(__file__).resolve().parents[2] / "data"
MIN_DAY_QUOTES, MIN_NIGHT_QUOTES = 5, 3
NIGHT_FROM_HOUR = 21


def _rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if any((v or "").strip() for v in r.values())]


_learned: tuple[float, dict] = (0.0, {})
LEARNED_TTL_S = 600


def learned() -> dict:
    """F28 model_params refit weekly from logged trips: {name: params}. Cached 10 min; {} if not configured or down."""
    global _learned
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not (url and key) or time.time() - _learned[0] < LEARNED_TTL_S:
        return _learned[1]
    try:
        r = httpx.get(f"{url}/rest/v1/model_params?select=name,params", headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=5)
        r.raise_for_status()
        _learned = (time.time(), {x["name"]: x["params"] for x in r.json()})
    except (httpx.HTTPError, ValueError, KeyError):
        _learned = (time.time(), _learned[1])
    return _learned[1]


def fare_models(data: Path = DATA) -> tuple[dict, dict[str, str]]:
    """Sheet/default fares, scaled by what logged trips actually cost (F28) once a vehicle has enough trips."""
    models, source = _sheet_fares(data)
    factor = learned().get("fare_factor", {})
    if not factor:
        return models, source
    models, source = {k: dict(v) for k, v in models.items()}, dict(source)
    for v, f in factor.items():
        if v in models:
            models[v]["base"] *= f
            models[v]["rate"] *= f
            source[v] += f", corrected by logged trips (x{f})"
    return models, source


@lru_cache
def _sheet_fares(data: Path = DATA) -> tuple[dict, dict[str, str]]:
    """Returns (models, source per vehicle). Fits fare = base + rate*km from day quotes and a night multiplier."""
    models = {k: v for k, v in json.loads((data / "fare_defaults.json").read_text()).items() if not k.startswith("_")}
    source = {v: "placeholder" for v in models}
    quotes = _rows(data / "fare_quotes.csv")
    for v in ("bike", "auto", "cab"):
        mine = [q for q in quotes if q["vehicle"].strip() == v and q["km"] and q["price_inr"]]
        is_night = [int(q["collected_at"].strip()[11:13]) >= NIGHT_FROM_HOUR for q in mine]
        day = [q for q, n in zip(mine, is_night) if not n and q.get("rainy", "").strip() != "yes"]
        night = [q for q, n in zip(mine, is_night) if n]
        if len(day) < MIN_DAY_QUOTES:
            continue
        base, rate = fit_fare([float(q["km"]) for q in day], [float(q["price_inr"]) for q in day])
        models[v] = {**models[v], "base": base, "rate": rate}
        if len(night) >= MIN_NIGHT_QUOTES:
            models[v]["night_mult"] = fare_multiplier(base, rate, [float(q["km"]) for q in night],
                                                      [float(q["price_inr"]) for q in night])
        source[v] = f"fitted from {len(day)} quotes"
    return models, source


def travel_ranges(data: Path = DATA) -> dict[str, dict[int, tuple[float, float]]]:
    """Team's ranges, with ranges measured from real trips home (F28) added on top."""
    out = {k: dict(v) for k, v in _sheet_ranges(data).items()}
    for place, slots in learned().get("travel_ranges", {}).items():
        for h, (lo, hi) in slots.items():
            out.setdefault(place, {})[int(h)] = (float(lo), float(hi))
    return out


@lru_cache
def _sheet_ranges(data: Path = DATA) -> dict[str, dict[int, tuple[float, float]]]:
    """{place name (lowercase): {depart hour: (low_min, high_min)}} from Google Maps 'depart at' ranges."""
    out: dict[str, dict[int, tuple[float, float]]] = {}
    for r in _rows(data / "travel_times.csv"):
        if r["low_min"] and r["high_min"]:
            out.setdefault(r["place"].strip().lower(), {})[int(r["depart_slot"][:2])] = (float(r["low_min"]), float(r["high_min"]))
    return out


@lru_cache
def metro(data: Path = DATA):
    """(stations {name: (lat, lng)}, edges, fare slabs) or None until the metro sheets are filled."""
    stations = {r["station"].strip(): (float(r["lat"]), float(r["lng"])) for r in _rows(data / "metro_stations.csv")}
    edges = [(r["from_station"].strip(), r["to_station"].strip(), r["line"].strip(), float(r["minutes"]), float(r["km"]))
             for r in _rows(data / "metro_edges.csv")]
    slabs = sorted((float(r["up_to_km"]), float(r["fare_inr"])) for r in _rows(data / "metro_fare_slabs.csv"))
    return (stations, edges, slabs) if stations and edges and slabs else None
