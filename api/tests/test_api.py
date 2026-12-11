import pytest
from fastapi.testclient import TestClient

from main import app

c = TestClient(app)


def test_health_and_endpoints():
    assert c.get("/health").json() == {"ok": True}
    r = c.post("/vehicle-mix", json={"people": 4, "cost": {"bike": 40, "auto": 95, "cab": 180}})
    assert r.json() == {"bike": 1, "auto": 1, "cab": 0}
    r = c.post("/late-risk", json={"trip_minutes": [30] * 17 + [40] * 3, "minutes_left": 35})
    assert r.json() == {"risk": 0.15, "level": "amber"}
    assert c.post("/curfew-zone", json={"minutes_to_curfew": 180, "stay": 90}).json() == {"one_way_minutes": 37.5}
    r = c.post("/settle", json={"balance": {"a": 30, "b": -10, "c": -20}})
    assert sorted((p["from"], p["amount"]) for p in r.json()) == [("b", 10), ("c", 20)]


def test_plan_reachable_transport_endpoints():
    t = {"home": {"a": 20}, "a": {"home": 20}}
    a = {"id": "a", "value": 5, "stay": 60, "cost": 100, "opens": 600, "closes": 1380, "tags": ["chill"]}
    r = c.post("/plan", json={"places": [a], "travel": t, "budget": 400, "start": 1020, "deadline": 1290})
    assert r.json() == {"stops": ["a"], "home_at": 1120}
    r = c.post("/reachable", json={"places": [a], "there_min": {"a": 20}, "back_p90_min": {"a": 30},
                                   "now": 1110, "curfew": 1290})
    assert r.json() == ["a"]
    models = {"auto": {"base": 25, "rate": 15, "kmph": 20}, "cab": {"base": 50, "rate": 20, "kmph": 20}}
    r = c.post("/transport-options", json={"people": 3, "km": 5, "models": models})
    assert r.json()[0]["mix"] == {"bike": 0, "auto": 1, "cab": 0} and r.json()[0]["per_person"] == pytest.approx(33.33)
