"""Load the team's collected data (data/*.csv). Every loader falls back cleanly when a sheet is still empty,
and says so, so the app can label estimates as estimates."""
import csv
import json
from functools import lru_cache
from pathlib import Path

from pocket.transport import fare_multiplier, fit_fare

DATA = Path(__file__).resolve().parents[2] / "data"
MIN_DAY_QUOTES, MIN_NIGHT_QUOTES = 5, 3
NIGHT_FROM_HOUR = 21


def _rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if any((v or "").strip() for v in r.values())]


@lru_cache
def fare_models(data: Path = DATA) -> tuple[dict, dict[str, str]]:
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


@lru_cache
def travel_ranges(data: Path = DATA) -> dict[str, dict[int, tuple[float, float]]]:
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
