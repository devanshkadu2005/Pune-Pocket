"""Phase 7: produces docs/RESULTS.md with a number for every row of the plan's Testing and evaluation table.
`cd api && python -m pocket.evaluate`. A row whose data hasn't been collected says exactly what is missing, never a
made-up number. Reads data/*.csv, data/planner_scenarios.json, data/ocr_results.json (from web/scripts/eval-ocr.ts)
and, when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set, the logged trips."""
import json
import os
import random
import statistics
from datetime import datetime
from pathlib import Path

import httpx

from pocket import money, outing, transport
from pocket.data import DATA, _rows
from pocket.learn import clean_trips

OUT = Path(__file__).resolve().parents[2] / "docs" / "RESULTS.md"
HIGH_RISK = 0.30          # red on the meter (transport.risk_level)
MIN_FARE_QUOTES = 7       # per vehicle: enough to fit on 80% and test on at least 2


def fare_accuracy(quotes: list[dict], seed: int = 7) -> dict[str, tuple[float, int]]:
    """{vehicle: (mean absolute error in ₹ on the held-out 20%, test count)}. Day, dry quotes only, like the model."""
    out = {}
    for v in ("bike", "auto", "cab"):
        q = [r for r in quotes if r["vehicle"].strip() == v and r["km"] and r["price_inr"]
             and int(r["collected_at"].strip()[11:13]) < 21 and r.get("rainy", "").strip() != "yes"]
        if len(q) < MIN_FARE_QUOTES:
            continue
        random.Random(seed).shuffle(q)
        cut = int(len(q) * 0.8)
        base, rate = transport.fit_fare([float(r["km"]) for r in q[:cut]], [float(r["price_inr"]) for r in q[:cut]])
        errs = [abs(transport.predict_fare(base, rate, float(r["km"])) - float(r["price_inr"])) for r in q[cut:]]
        out[v] = (round(statistics.mean(errs), 1), len(errs))
    return out


def return_time(trips: list[dict]) -> tuple[float, int] | None:
    """Share of trips home that took no longer than the worst case shown when the group left."""
    t = [x for x in trips if x.get("predicted_p90") is not None]
    return (sum(float(x["minutes"]) <= float(x["predicted_p90"]) for x in t) / len(t), len(t)) if t else None


def risk_meter(trips: list[dict]) -> dict | None:
    """Late rate for trips that left on red (≥30% risk) vs the rest. A useful meter shows a clearly higher rate on red."""
    t = [x for x in trips if x.get("risk_at_leave") is not None and x.get("late") is not None]
    if not t:
        return None
    hi = [x["late"] for x in t if float(x["risk_at_leave"]) >= HIGH_RISK]
    lo = [x["late"] for x in t if float(x["risk_at_leave"]) < HIGH_RISK]
    rate = lambda xs: round(sum(xs) / len(xs), 2) if xs else None  # noqa: E731
    return {"high_risk_trips": len(hi), "late_rate_high": rate(hi), "other_trips": len(lo), "late_rate_other": rate(lo)}


def min_payments(balance: list[int]) -> int:
    """True minimum number of payments: n − (most groups the people can be split into that each sum to zero)."""
    b = [x for x in balance if x]
    n = len(b)
    best = [0] * (1 << n)
    total = [0] * (1 << n)
    for m in range(1, 1 << n):
        low = m & -m
        total[m] = total[m ^ low] + b[low.bit_length() - 1]
        best[m] = max(best[m ^ (1 << i)] for i in range(n) if m >> i & 1) + (total[m] == 0)
    return n - best[(1 << n) - 1]


def settle_up(sets: int = 300, seed: int = 11, step: int = 1) -> dict:
    """Random groups of 3–8 people; greedy payments vs the brute-force minimum. step=1: any rupee amount;
    step=50: round amounts like real bills, where small sub-groups often cancel out and greedy can miss it."""
    rng, extra, exact, worst = random.Random(seed), [], 0, 0
    for _ in range(sets):
        people = rng.randint(3, 8)
        bal = [rng.choice([-1, 1]) * step * rng.randint(0, 2000 // step) for _ in range(people - 1)]
        bal.append(-sum(bal))
        got = len(money.settle({str(i): v for i, v in enumerate(bal)}))
        best = min_payments(bal)
        assert got >= best, "greedy can never beat the true minimum"
        extra.append(got - best)
        exact += got == best
        worst = max(worst, got - best)
    return {"sets": sets, "share_optimal": round(exact / sets, 3), "avg_extra": round(statistics.mean(extra), 3), "worst_extra": worst}


def sus(rows: list[dict]) -> dict | None:
    """System Usability Scale: odd items score r−1, even items 5−r, sum × 2.5 (0–100)."""
    scores = []
    for r in rows:
        q = [int(r[f"q{i}"]) for i in range(1, 11)]
        scores.append(2.5 * sum((x - 1) if i % 2 == 0 else (5 - x) for i, x in enumerate(q)))
    if not scores:
        return None
    mins = lambda k: [float(r[k]) for r in rows if r.get(k)]  # noqa: E731
    return {"people": len(scores), "sus": round(statistics.mean(scores), 1),
            "minutes_by_hand": round(statistics.mean(mins("minutes_by_hand")), 1) if mins("minutes_by_hand") else None,
            "minutes_with_app": round(statistics.mean(mins("minutes_with_app")), 1) if mins("minutes_with_app") else None,
            "mistakes_by_hand": sum(mins("mistakes_by_hand")), "mistakes_with_app": sum(mins("mistakes_with_app"))}


def planner_quality(scenarios: list[dict]) -> tuple[int, int, list[str]]:
    """(matched or beat, total, notes). App wins when every stop the team chose is visited, it is home before the
    curfew, and it costs no more per person than the paper plan."""
    won, notes = 0, []
    for s in scenarios:
        p = outing.plan_outing(**s["inputs"], rain=False)
        paper = s["paper"]
        ok = (not p.get("problem") and set(paper["stops"]) <= {x["id"] for x in p["stops"]}
              and p["home_at"] <= s["inputs"]["curfew_min"] and p["cost_per_person"] <= paper["cost_per_person"])
        won += ok
        notes.append(f"{s['name']}: app ₹{p.get('cost_per_person')} home {p.get('home_at')} vs paper ₹{paper['cost_per_person']} → {'match/beat' if ok else 'worse'}")
    return won, len(scenarios), notes


def _trips() -> list[dict]:
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not (url and key):
        return []
    r = httpx.get(f"{url}/rest/v1/trips?select=minutes,km,fare,predicted_fare,predicted_p90,risk_at_leave,late",
                  headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=20)
    r.raise_for_status()
    return clean_trips([{**t, "km": float(t["km"] or 0), "minutes": float(t["minutes"])} for t in r.json()])


def report(data: Path = DATA) -> str:
    L = [f"# Results\n\nGenerated {datetime.now():%d %b %Y %H:%M} by `python -m pocket.evaluate`. Rows without data say what "
         "is missing; no number here is estimated or invented.\n\n| What | Result |\n| --- | --- |"]
    fa = fare_accuracy(_rows(data / "fare_quotes.csv"))
    L.append("| Fare accuracy (fit on 80% of quotes, test on 20%) | " + ("; ".join(f"{v}: ₹{e} average error on {n} quotes" for v, (e, n) in fa.items())
             or f"Not measured yet: needs at least {MIN_FARE_QUOTES} daytime quotes per vehicle in data/fare_quotes.csv") + " |")
    trips = _trips()
    rt = return_time(trips)
    L.append("| Return-time accuracy | " + (f"{rt[0]:.0%} of {rt[1]} trips were back within the worst case shown at leave time" if rt
             else "Not measured yet: needs logged trips (tap “We're leaving now” and “I'm back” on real outings)") + " |")
    rm = risk_meter(trips)
    L.append("| Late-risk meter | " + (f"left on red: {rm['high_risk_trips']} trips, late rate {rm['late_rate_high']}; others: {rm['other_trips']} trips, late rate {rm['late_rate_other']}" if rm
             else "Not measured yet: needs logged trips") + " |")
    sc_path = data / "planner_scenarios.json"
    scenarios = json.loads(sc_path.read_text(encoding="utf-8"))["scenarios"] if sc_path.exists() else []
    if scenarios:
        won, n, notes = planner_quality(scenarios)
        L.append(f"| Planner quality | App matched or beat the paper plan in {won} of {n} scenarios |")
    else:
        L.append("| Planner quality | Not measured yet: add the team's 10 paper plans to data/planner_scenarios.json |")
    ocr_path = data / "ocr_results.json"
    ocr = json.loads(ocr_path.read_text(encoding="utf-8")) if ocr_path.exists() else None
    if ocr and ocr["upi"]["n"]:
        u = ocr["upi"]
        L.append(f"| UPI scan | amount correct {u['amount_ok']}/{u['n']} ({u['amount_ok'] / u['n']:.0%}); payee correct {u['payee_ok']}/{u['n']} ({u['payee_ok'] / u['n']:.0%}) |")
    else:
        L.append("| UPI scan | Not measured yet: add screenshots to data/ocr/ and rows to data/ocr_test_set.csv, then run `node web/scripts/eval-ocr.ts` |")
    if ocr and ocr["bill"]["items"]:
        b = ocr["bill"]
        L.append(f"| Bill scan | {b['items_ok']}/{b['items']} items read correctly ({b['items_ok'] / b['items']:.0%}) over {b['n']} bills |")
    else:
        L.append("| Bill scan | Not measured yet: same as UPI scan, with `kind` = bill |")
    s, r = settle_up(), settle_up(step=50)
    L.append(f"| Settle-up (vs brute-force minimum, {s['sets']} random groups of 3–8 each) | any amounts: optimal in {s['share_optimal']:.0%}, "
             f"{s['avg_extra']} extra payments on average; round ₹50 amounts: optimal in {r['share_optimal']:.0%}, "
             f"{r['avg_extra']} extra on average, at most {r['worst_extra']} |")
    u = sus(_rows(data / "sus_responses.csv"))
    L.append("| Usability (SUS, 68 = average) | " + (f"SUS {u['sus']} from {u['people']} students; minutes by hand {u['minutes_by_hand']} vs app {u['minutes_with_app']}; "
             f"mistakes {u['mistakes_by_hand']:.0f} vs {u['mistakes_with_app']:.0f}" if u else "Not measured yet: fill data/sus_responses.csv after the usability test") + " |")
    L.append("| Problem survey | Run the Google Form (50+ students) and paste the charts into the report |")
    L.append("| Field test | Record 3–5 real outings in docs/field-test.md: what broke, what helped, quotes |")
    if scenarios:
        L.append("\n## Planner scenarios\n\n" + "\n".join(f"- {n}" for n in notes))
    return "\n".join(L) + "\n"


def demo() -> None:
    """Self-checks for the evaluation maths (run by pytest)."""
    assert min_payments([100, -100]) == 1
    assert min_payments([50, 50, -50, -50]) == 2, "two separate pairs"
    assert min_payments([30, -10, -10, -10]) == 3
    assert sus([{f"q{i}": (5 if i % 2 else 1) for i in range(1, 11)}])["sus"] == 100.0
    assert sus([{f"q{i}": 3 for i in range(1, 11)}])["sus"] == 50.0


if __name__ == "__main__":
    OUT.write_text(report(), encoding="utf-8")
    print(OUT.read_text(encoding="utf-8"))
