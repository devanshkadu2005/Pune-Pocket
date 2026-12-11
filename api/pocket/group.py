"""F2 hidden budget range, F4 Borda vote, F10 vehicle mix."""
from itertools import product

SEATS = {"bike": 1, "auto": 3, "cab": 4}


def budget_range(budgets: list[int]) -> tuple[int, int] | None:
    """Lowest budget floored to Rs100, shown as a Rs100-wide band. Needs 3+ people."""
    if len(budgets) < 3:
        return None
    lo = min(budgets) // 100 * 100
    return lo, lo + 100


def borda(rankings: list[list[str]], price: dict[str, float] | None = None) -> str:
    """Each ranking lists options best-first. n options: first gets n-1 points ... last 0. Ties -> cheaper."""
    pts: dict[str, int] = {}
    for r in rankings:
        for i, opt in enumerate(r):
            pts[opt] = pts.get(opt, 0) + len(r) - 1 - i
    price = price or {}
    return max(pts, key=lambda o: (pts[o], -price.get(o, 0)))


def vehicle_mix(people: int, cost: dict[str, float]) -> dict[str, int]:
    """Cheapest counts of bikes/autos/cabs that seat everyone. Brute force: tiny search space.
    A vehicle missing from `cost` is not allowed (e.g. no bikes in rain)."""
    def upto(v):
        return range(-(-people // SEATS[v]) + 1) if v in cost else range(1)
    best, best_cost = None, float("inf")
    for b, a, c in product(upto("bike"), upto("auto"), upto("cab")):
        if b * SEATS["bike"] + a * SEATS["auto"] + c * SEATS["cab"] < people:
            continue
        total = b * cost.get("bike", 0) + a * cost.get("auto", 0) + c * cost.get("cab", 0)
        if total < best_cost:
            best, best_cost = {"bike": b, "auto": a, "cab": c}, total
    return best
