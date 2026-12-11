"""Hand-worked examples from the build plan, plus property checks."""
import random
from itertools import combinations

import numpy as np
import pytest

from pocket.group import borda, budget_range, vehicle_mix
from pocket.learn import clean_trips, crowd_level, recommend
from pocket.money import equal_split, parse_bill, parse_upi, settle, split_bill
from pocket.planner import matches_prefs, plan, reachable, simulate
from pocket.transport import (fare_multiplier, fit_fare, group_options, late_risk, metro_fare,
                              metro_route, one_way_limit, plan_times, predict_fare)

COST = {"bike": 40, "auto": 95, "cab": 180}


def test_budget_range():
    assert budget_range([450, 520, 600]) == (400, 500)
    assert budget_range([450, 520]) is None  # 2 people would reveal the other's budget


def test_borda_and_tie_goes_to_cheaper():
    assert borda([["fc", "vaishali", "mall", "park"], ["vaishali", "fc", "park", "mall"],
                  ["fc", "mall", "vaishali", "park"]]) == "fc"
    assert borda([["a", "b"], ["b", "a"]], price={"a": 300, "b": 200}) == "b"


def test_vehicle_mix():
    assert vehicle_mix(4, COST) == {"bike": 1, "auto": 1, "cab": 0}  # beats a cab (135 < 180)
    assert vehicle_mix(5, COST) == {"bike": 2, "auto": 1, "cab": 0}
    for n in range(1, 9):
        m = vehicle_mix(n, COST)
        assert m["bike"] + 3 * m["auto"] + 4 * m["cab"] >= n


def test_fare_line_and_multiplier():
    base, rate = fit_fare([2, 4, 6, 8], [45, 70, 95, 120])
    assert (round(base), round(rate, 1)) == (20, 12.5)
    assert round(predict_fare(base, rate, 6)) == 95
    assert round(predict_fare(base, rate, 6, 1.2)) == 114  # plan example: night 1.2x
    assert fare_multiplier(base, rate, [2, 6], [54, 114]) == pytest.approx(1.2)  # night quotes 1.2x the line


def test_travel_time_ranges():
    med, p90 = plan_times([28, 31, 33, 35, 44])
    assert med == 33 and round(p90) == 40


def test_late_risk():
    trips = [30] * 17 + [40] * 3
    assert late_risk(trips, 35) == (0.15, "amber")
    assert late_risk([30] * 10, 35)[1] == "green"
    assert late_risk([50] * 10, 35)[1] == "red"


def test_curfew_zone():
    assert one_way_limit(180, 15, 90) == 37.5
    assert one_way_limit(60, 15, 90) == 0  # impossible, never negative


def test_bill_parse_and_split():
    text = "Paneer tikka 220.00\nNaan 40\nCGST 2.5% 15.00\nTotal 275.00\nThank you"
    items, extras = parse_bill(text)
    assert items == [("Paneer tikka", 220.0), ("Naan", 40.0)]
    assert extras["total"] == 275.0
    shares = split_bill({"A": [220], "B": [40]}, 15)
    assert shares == {"A": 232.69, "B": 42.31} and round(sum(shares.values()), 2) == 275.0


def test_upi_parse():
    assert parse_upi("Paid to Shrutika Patil\n₹1,250.50\nPayment successful") == (1250.5, "Shrutika Patil")
    assert parse_upi("nothing here") == (None, None)


def test_equal_split_keeps_every_paisa():
    s = equal_split(100, ["a", "b", "c"])
    assert round(sum(s.values()), 2) == 100.0


def _true_min_payments(bal):
    """Brute force: payments = nonzero people - max number of zero-sum groups."""
    vals = [round(v * 100) for v in bal.values() if round(v * 100)]
    n = len(vals)
    zero = [m for m in range(1, 1 << n) if sum(vals[i] for i in range(n) if m >> i & 1) == 0]
    best = [0] * (1 << n)
    for m in range(1, 1 << n):
        best[m] = max([best[m ^ z] + 1 for z in zero if z & m == z] or [0])
    return n - best[(1 << n) - 1] if n else 0


def test_settle_clears_balances_and_is_near_minimum():
    rng = random.Random(7)
    worst_gap = 0
    for _ in range(200):
        n = rng.randint(2, 7)
        v = [rng.randint(-50, 50) for _ in range(n - 1)]
        bal = {f"p{i}": x for i, x in enumerate(v + [-sum(v)])}
        pays = settle(bal)
        net = dict(bal)
        for d, c, a in pays:
            net[d] += a
            net[c] -= a
        assert all(abs(x) < 1e-6 for x in net.values())
        assert len(pays) <= max(0, sum(1 for x in bal.values() if x) - 1)
        worst_gap = max(worst_gap, len(pays) - _true_min_payments(bal))
    assert worst_gap <= 3  # greedy: few payments, not always the minimum (documented in the plan)


def test_clean_trips():
    ok = {"fare": 100, "predicted_fare": 95, "km": 5, "minutes": 20}
    typo = {"fare": 1000, "predicted_fare": 95, "km": 5, "minutes": 20}
    teleport = {"fare": 100, "predicted_fare": 95, "km": 30, "minutes": 10}
    assert clean_trips([ok, typo, teleport]) == [ok]


def test_crowd_decay():
    assert crowd_level([(4, 0), (2, 14)]) == pytest.approx((4 + 2 * 0.5) / 1.5)
    assert crowd_level([]) is None


def test_recommend():
    #            cafe park mall zoo
    r = np.array([[5, 4, 0, 0],   # target user: liked cafe + park
                  [5, 5, 4, 0],   # similar user also loved mall
                  [0, 0, 0, 5]])  # unrelated user loved zoo
    assert recommend(r, 0, k=1) == [2]


H = 60  # minutes per hour, for readable times
T = {"home": {"a": 20, "b": 10, "c": 15}, "a": {"home": 20, "b": 5, "c": 5},
     "b": {"home": 10, "a": 5, "c": 5}, "c": {"home": 15, "a": 5, "b": 5}}


def place(id, value, cost, opens=10 * H, closes=23 * H, tags=(), stay=40):
    return {"id": id, "value": value, "stay": stay, "cost": cost, "opens": opens, "closes": closes, "tags": list(tags)}


def test_planner_fits_budget_time_and_is_best():
    places = [place("a", 9, 200), place("b", 8, 150), place("c", 3, 100)]
    stops, home = plan(places, T, budget=400, start=17 * H, deadline=17 * H + 130)
    assert {p["id"] for p in stops} == {"a", "b"}          # a+b (17) beats a+c (12), b+c (11); all three overrun time
    assert home <= 17 * H + 130 and sum(p["cost"] for p in stops) <= 400
    assert plan(places, T, budget=10, start=17 * H, deadline=21 * H) == ([], None)


def test_planner_respects_opening_hours():
    shut = place("a", 9, 100, opens=10 * H, closes=17 * H + 30)   # closes before a visit can finish
    later = place("b", 5, 100, opens=17 * H + 30)                  # opens after arrival: wait for it
    assert simulate([shut], T, 17 * H, 22 * H) is None
    assert simulate([later], T, 17 * H, 22 * H) == 17 * H + 30 + 40 + 10
    stops, _ = plan([shut, later], T, 500, 17 * H, 22 * H)
    assert [p["id"] for p in stops] == ["b"]


def test_preferences():
    veg_food, meat_food, jain_food = (place(i, 5, 100, tags=t) for i, t in
                                      [("v", ["food", "veg"]), ("m", ["food"]), ("j", ["food", "veg", "jain"])])
    assert [p["id"] for p in (veg_food, meat_food, jain_food) if matches_prefs(p, "veg")] == ["v", "j"]
    assert [p["id"] for p in (veg_food, meat_food, jain_food) if matches_prefs(p, "jain")] == ["j"]
    assert not matches_prefs({**veg_food, "walk_m": 900}, "any", walk_limit_m=500)
    # mood boosts score: chill place wins over a higher base value when the group wants chill
    chill, shop = place("a", 5, 100, tags=["chill"]), place("b", 6, 100, tags=["shopping"])
    stops, _ = plan([chill, shop], T, 100, 17 * H, 22 * H, moods=["chill", "chill"])
    assert [p["id"] for p in stops] == ["a"]


def test_reachable_before_curfew():
    p = [place("fc", 5, 100, stay=90), place("far", 5, 100, stay=90)]
    now, curfew = 18 * H + 30, 21 * H + 30            # 3 h left
    ok = reachable(p, {"fc": 25, "far": 50}, {"fc": 40, "far": 60}, now, curfew)
    assert [x["id"] for x in ok] == ["fc"]             # 25+90+40+15 = 170 <= 180; far: 215 > 180


MODELS = {"bike": {"base": 15, "rate": 6, "kmph": 22, "night_mult": 1.2},
          "auto": {"base": 25, "rate": 15, "kmph": 20, "night_mult": 1.2},
          "cab": {"base": 50, "rate": 20, "kmph": 20, "night_mult": 1.3}}


def test_transport_compare_and_rain():
    opts = group_options(4, 5, MODELS)
    # 5 km: bike 45, auto 100, cab 150 -> auto + bike = 145 beats 4 bikes (180) and a cab (150)
    assert opts[0]["mix"] == {"bike": 1, "auto": 1, "cab": 0} and opts[0]["total"] == 145
    rain = group_options(4, 5, MODELS, rain=True)
    assert rain[0]["mix"] == {"bike": 0, "auto": 0, "cab": 1} and rain[0]["total"] == 150     # no bikes in rain
    assert rain[0]["minutes"] == pytest.approx(5 / 20 * 60 * 1.25)                            # 25% slower
    assert group_options(4, 5, MODELS, night=True)[0]["total"] == pytest.approx(145 * 1.2)


def test_transport_metro_combo():
    metro = {"access_km": 0.8, "egress_km": 2.5, "minutes": 18, "fare": 20}
    opts = {o["mode"]: o for o in group_options(4, 9, MODELS, metro=metro)}
    egress = group_options(4, 2.5, MODELS, walk_limit_km=0)[0]
    assert opts["metro"]["total"] == pytest.approx(80 + egress["total"])  # 4 tickets + cheapest ride for last leg
    assert opts["metro"]["per_person"] < opts["ride"]["per_person"]


def test_metro_route_counts_line_changes():
    edges = [("PCMC", "Civil Court", "purple", 20, 10), ("Civil Court", "Swargate", "purple", 8, 4),
             ("Vanaz", "Civil Court", "aqua", 15, 7), ("Civil Court", "Ramwadi", "aqua", 14, 7)]
    mins, km, path, changes = metro_route(edges, "PCMC", "Ramwadi")
    assert (mins, km, changes) == (20 + 14 + 5, 17, 1) and path == ["PCMC", "Civil Court", "Ramwadi"]
    assert metro_route(edges, "PCMC", "Swargate")[3] == 0
    assert metro_route(edges, "PCMC", "Nowhere") is None
    assert metro_fare(17, [(2, 10), (10, 20), (30, 30)]) == 30
