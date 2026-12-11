"""Phase 6: retraining (F28), picks (F31). Trips below are made-up test inputs, not collected data."""
from fastapi.testclient import TestClient

import main
from pocket import data, learn, retrain


def trip(minutes, fare=60, predicted=50, km=6, route="Tulsi Baug → hostel", vehicle="auto", hour=21):
    return {"route": route, "vehicle": vehicle, "km": km, "fare": fare, "minutes": minutes, "predicted_fare": predicted, "depart_hour": hour}


def test_fit_needs_enough_clean_trips():
    ranges, factor, n = retrain.fit([trip(m) for m in (25, 28, 30, 33, 40)] + [trip(2, km=6)] + [trip(30, fare=500)])
    assert n == 5, "a 180 km/h trip and a 10x fare are thrown out"
    lo, hi = ranges["tulsi baug"]["21"]
    assert 25 <= lo < 28 and 37 < hi <= 40
    assert factor == {"auto": 1.2}
    assert retrain.fit([trip(30)] * 4)[:2] == ({}, {}), "4 trips are not enough"


def test_learned_params_update_predictions(monkeypatch):
    base_models, _ = data.fare_models()
    monkeypatch.setattr(data, "learned", lambda: {"fare_factor": {"auto": 1.5}, "travel_ranges": {"tulsi baug": {"21": [24, 41]}}})
    models, source = data.fare_models()
    assert models["auto"]["rate"] == base_models["auto"]["rate"] * 1.5 and "logged trips" in source["auto"]
    assert data.travel_ranges()["tulsi baug"][21] == (24.0, 41.0)
    assert data.fare_models()[0]["auto"]["rate"] != data._sheet_fares()[0]["auto"]["rate"], "cached sheet fares not mutated"


def test_picks_similar_students_then_moods():
    reviews = [{"user_id": u, "place_id": p, "rating": r} for u, p, r in
               (("me", 1, 5), ("a", 1, 5), ("a", 2, 5), ("b", 1, 1), ("b", 3, 5), ("c", 4, 5))]
    places = [{"id": 1, "tags": ["food"]}, {"id": 2, "tags": ["chill"]}, {"id": 3, "tags": ["shopping"]}, {"id": 4, "tags": []}]
    ids, basis = learn.picks(reviews, "me", places, [])
    assert basis == "similar" and ids[0] == 2, "a rated like me and loved place 2"
    assert 4 not in ids, "place 4 is liked only by someone with nothing in common with me: no signal, no pick"
    assert learn.picks([], "new", places, ["shopping"]) == ([3], "tags")
    assert learn.picks([], "new", places, []) == ([], "none")


def test_picks_needs_server_config(monkeypatch):
    monkeypatch.setattr(main, "SUPABASE_URL", "")
    assert TestClient(main.app).post("/picks", headers={"Authorization": "Bearer x"}).status_code == 503
