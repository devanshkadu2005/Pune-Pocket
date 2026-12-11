"""Phase 3: data loaders, weather, isochrones, curfew map and the full evening plan."""
import json
import shutil

import pytest
from fastapi.testclient import TestClient

from main import app
from pocket import data, external, geo, outing, transport

VIT = (18.4636, 73.8682)
FC = {"id": 1, "name": "FC Road", "lat": 18.5236, "lng": 73.8410, "tags": ["food", "shopping"], "price_min": 150}
VAISHALI = {"id": 2, "name": "Vaishali, FC Road", "lat": 18.5207, "lng": 73.8410, "tags": ["food"], "price_min": 120}
GOODLUCK = {"id": 3, "name": "Goodluck Cafe, FC Road", "lat": 18.5175, "lng": 73.8410, "tags": ["food"], "price_min": 100}
SINHAGAD = {"id": 4, "name": "Sinhagad Fort", "lat": 18.3660, "lng": 73.7550, "tags": ["sightseeing"], "price_min": 0}
PLACES = [FC, VAISHALI, GOODLUCK, SINHAGAD]
H = 60


def _data_dir(tmp_path, quotes="", ranges="", stations="", edges="", slabs=""):
    shutil.copy(data.DATA / "fare_defaults.json", tmp_path)
    (tmp_path / "fare_quotes.csv").write_text(
        "quote_id,collected_at,collector,route_from,route_to,km,vehicle,app,price_inr,surge_shown,rainy,screenshot_file\n" + quotes)
    (tmp_path / "travel_times.csv").write_text(
        "record_id,collected_at,collector,place,weekday_or_weekend,depart_slot,low_min,high_min,source\n" + ranges)
    (tmp_path / "metro_stations.csv").write_text("station,lat,lng\n" + stations)
    (tmp_path / "metro_edges.csv").write_text("from_station,to_station,line,minutes,km\n" + edges)
    (tmp_path / "metro_fare_slabs.csv").write_text("up_to_km,fare_inr\n" + slabs)
    return tmp_path


def test_fare_models_fit_from_quotes_else_placeholder(tmp_path):
    day = "".join(f"{i},2026-12-20 18:00,S,VIT,X,{k},auto,uber,{25 + 15 * k},no,no,f.png\n" for i, k in enumerate([2, 4, 6, 8, 10]))
    night = "".join(f"n{i},2026-12-20 21:30,S,VIT,X,{k},auto,uber,{(25 + 15 * k) * 1.2},no,no,f.png\n" for i, k in enumerate([2, 6, 10]))
    models, source = data.fare_models(_data_dir(tmp_path, day + night))
    assert models["auto"]["base"] == pytest.approx(25) and models["auto"]["rate"] == pytest.approx(15)
    assert models["auto"]["night_mult"] == pytest.approx(1.2)
    assert source["auto"] == "fitted from 5 quotes" and source["bike"] == "placeholder"


def test_travel_ranges_and_metro_loaders(tmp_path):
    d = _data_dir(tmp_path, ranges="1,2026-12-20 17:00,S,FC Road,weekday,19:00,25,40,gmaps\n")
    assert data.travel_ranges(d) == {"fc road": {19: (25.0, 40.0)}}
    assert data.metro(d) is None                       # empty sheets -> no metro option yet
    d2 = _data_dir(tmp_path / "m" if (tmp_path / "m").mkdir() is None else tmp_path,
                   stations="A,18.5,73.8\nB,18.6,73.9\n", edges="A,B,purple,10,5\n", slabs="10,20\n30,30\n")
    stations, edges, slabs = data.metro(d2)
    assert set(stations) == {"A", "B"} and edges == [("A", "B", "purple", 10.0, 5.0)] and slabs[0] == (10.0, 20.0)


def test_rain_forecast():
    hourly = {"time": [f"2026-12-20T{h:02d}:00" for h in range(24)],
              "precipitation_probability": [0] * 24, "precipitation": [0.0] * 24}
    hourly["precipitation_probability"][19] = 70
    fake = lambda url, params: {"hourly": hourly}  # noqa: E731
    assert external.rain_expected("2026-12-20", 17 * H, 21 * H + 30, fetch=fake) is True
    assert external.rain_expected("2026-12-20", 8 * H, 12 * H, fetch=fake) is False

    def down(url, params):
        raise OSError("offline")
    assert external.rain_expected("2026-12-20", 17 * H, 21 * H, fetch=down) is None


def test_isochrone_needs_key_and_never_raises():
    poly = {"type": "FeatureCollection", "features": []}
    assert external.isochrone(*VIT, 37, None) is None
    seen = {}

    def post(url, body, key):
        seen.update(body)
        return poly
    assert external.isochrone(*VIT, 37, "k", post=post) == poly
    assert seen["range"] == [35 * 60] and seen["locations"] == [[73.868, 18.464]]   # rounded for the cache

    def broken(url, body, key):
        raise OSError("quota")
    assert external.isochrone(*VIT, 37, "k", post=broken) is None


def test_curfew_map_marks_far_places():
    out = outing.curfew_map(VIT, PLACES, now_min=18 * H, curfew_min=21 * H + 30, stay=90)
    fits = {p["id"]: p for p in out["places"]}
    assert fits[1]["fits"] and not fits[4]["fits"]    # FC Road (~7 km) fits, Sinhagad (~20 km) doesn't
    assert 25 <= fits[1]["there_min"] <= 45 and fits[1]["back_min"] > fits[1]["there_min"]
    assert out["one_way_minutes"] == 52.5             # (210 - 15 buffer - 90 stay) / 2
    late = outing.curfew_map(VIT, PLACES, now_min=19 * H, curfew_min=21 * H + 30, stay=90)
    assert not any(p["fits"] for p in late["places"] if p["id"] == 1)   # 2.5 h left: FC Road no longer fits
    assert out["estimated_zone"] and out["zone"]["type"] == "circle" and out["zone"]["radius_km"] > 0


def test_plan_outing_builds_evening_around_winner():
    p = outing.plan_outing(VIT, PLACES, winner_id=1, people=4, budget=500, date="2026-12-18",
                           start_min=17 * H, curfew_min=21 * H + 30, rain=False)
    ids = [s["id"] for s in p["stops"]]
    assert 1 in ids and 4 not in ids                  # winner kept, far fort skipped
    assert p["home_at"] <= 21 * H + 30 - outing.BUFFER
    assert p["stops"][-1]["leave"] <= p["leave_by"]
    assert p["legs"][0]["from"] == "home" and p["legs"][-1]["to"] == "home" and len(p["legs"]) == len(ids) + 1
    assert all(a["leave"] <= b["arrive"] for a, b in zip(p["stops"], p["stops"][1:]))
    assert any("placeholder" in w for w in p["warnings"]) and any("estimates" in w for w in p["warnings"])
    assert 0 < p["cost_per_person"] <= 500


def test_rain_moves_leave_time_earlier_and_drops_bikes():
    kw = dict(origin=VIT, places=PLACES, winner_id=1, people=4, budget=500, date="2026-12-18",
              start_min=17 * H, curfew_min=21 * H + 30)
    dry = outing.plan_outing(**kw, rain=False)
    wet = outing.plan_outing(**kw, rain=True)
    assert wet["leave_by"] <= dry["leave_by"] - transport.RAIN_LEAVE_EARLIER_MIN
    assert all(lg.get("mix", {}).get("bike", 0) == 0 for lg in wet["legs"])
    forecast = outing.plan_outing(**kw, fetch_rain=lambda *a: None)
    assert any("forecast unavailable" in w for w in forecast["warnings"]) and forecast["rain"] is False


def test_plan_outing_when_winner_cannot_fit():
    p = outing.plan_outing(VIT, PLACES, winner_id=4, people=4, budget=500, date="2026-12-18",
                           start_min=20 * H, curfew_min=21 * H + 30, rain=False)
    assert p["stops"] == [] and "doesn't fit" in p["problem"]


def test_opening_hours_window():
    p = {**FC, "hours": [{"weekday": 5, "opens": "18:00", "closes": "01:00"}]}
    assert outing.window(p, 5) == (18 * H, 25 * H, True)       # past midnight
    assert outing.window(p, 4)[2] is False                      # unverified day -> assumed open, flagged


def test_api_plan_outing_validates():
    c = TestClient(app)
    body = {"origin": list(VIT), "places": PLACES, "winner_id": 1, "people": 4, "budget": 500,
            "date": "2026-12-18", "start_min": 17 * H, "curfew_min": 21 * H + 30, "rain": False}
    r = c.post("/plan-outing", json=body)
    assert r.status_code == 200 and r.json()["stops"]
    assert c.post("/plan-outing", json={**body, "date": "18/12/2026"}).status_code == 422
    assert c.post("/plan-outing", json={**body, "winner_id": 99}).status_code == 422
    assert c.post("/curfew-map", json={"origin": list(VIT), "places": PLACES, "now_min": 1110, "curfew_min": 1290}).status_code == 200
    r = c.options("/plan-outing", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_geo_distance():
    assert geo.km(VIT, (FC["lat"], FC["lng"])) == pytest.approx(7.25, abs=0.2)
    assert json.dumps(outing.curfew_map(VIT, [], 1110, 1290))   # empty list is fine and serialisable


def test_rain_prefers_indoor():
    garden = {"id": 5, "name": "Saras Baug", "lat": 18.5005, "lng": 73.8520, "tags": ["sightseeing"], "price_min": 0}
    mall = {"id": 6, "name": "Mall", "lat": 18.5010, "lng": 73.8530, "tags": ["shopping"], "price_min": 50}
    kw = dict(origin=VIT, places=[FC, garden, mall], winner_id=1, people=4, budget=400, date="2026-12-18",
              start_min=17 * H, curfew_min=21 * H + 15)   # room for FC Road + one more stop
    dry = [s["id"] for s in outing.plan_outing(**kw, rain=False)["stops"]]
    wet = [s["id"] for s in outing.plan_outing(**kw, rain=True)["stops"]]
    assert outing.is_outdoor(garden) and not outing.is_outdoor(FC)
    assert 5 in dry and 6 not in dry, dry          # dry: the free garden wins the tie
    assert 5 not in wet and 6 in wet, wet          # rain: the indoor mall wins
