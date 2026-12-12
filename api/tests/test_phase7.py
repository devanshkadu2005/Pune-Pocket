"""Phase 7 evaluation maths. Quotes and trips below are made-up test inputs, not collected data."""
from pocket import evaluate


def test_self_checks_and_settle_up_never_beats_minimum():
    evaluate.demo()
    s = evaluate.settle_up(sets=60, step=50)
    assert 0 < s["share_optimal"] <= 1 and s["avg_extra"] >= 0


def test_fare_accuracy_holds_out_20_percent():
    quotes = [{"vehicle": "auto", "km": str(k), "price_inr": str(30 + 15 * k), "collected_at": "2027-01-10 18:00", "rainy": ""} for k in range(1, 11)]
    err = evaluate.fare_accuracy(quotes)
    assert err["auto"][1] == 2 and err["auto"][0] < 1, "a perfect line predicts the held-out quotes"
    assert evaluate.fare_accuracy(quotes[:5]) == {}, "too few quotes: not measured"


def test_trip_rows():
    trips = [{"minutes": 30, "predicted_p90": 35, "risk_at_leave": 0.5, "late": True},
             {"minutes": 40, "predicted_p90": 35, "risk_at_leave": 0.05, "late": False},
             {"minutes": 20, "predicted_p90": None, "risk_at_leave": None, "late": None}]
    assert evaluate.return_time(trips) == (0.5, 2)
    assert evaluate.risk_meter(trips) == {"high_risk_trips": 1, "late_rate_high": 1.0, "other_trips": 1, "late_rate_other": 0.0}
    assert evaluate.return_time([]) is None


def test_report_never_invents_numbers(tmp_path, monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    text = evaluate.report(tmp_path)
    assert text.count("Not measured yet") == 7 and "Settle-up" in text, "every data-less row says so"


def test_api_rejects_nan_and_huge_groups_without_crashing():
    from fastapi.testclient import TestClient
    from main import app
    c = TestClient(app)
    r = c.post("/vehicle-mix", content=b'{"people": NaN, "budget": Infinity}', headers={"Content-Type": "application/json"})
    assert r.status_code == 422 and "NaN" not in r.text
    assert c.post("/settle", json={"balance": {f"u{i}": 0 for i in range(101)}}).status_code == 422


def test_settle_unbalanced_input_terminates():
    from pocket import money
    assert money.settle({"a": 1}) == []
    assert money.settle({"a": 5, "b": -3}) == [("b", "a", 3.0)]
