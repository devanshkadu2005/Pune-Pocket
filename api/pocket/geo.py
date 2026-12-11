"""Distances and travel-time ESTIMATES. Used only until travel_times.csv / ORS give real road times."""
from math import asin, cos, radians, sin, sqrt

# ponytail: straight line x 1.4 approximates city roads; replace with ORS matrix or collected travel times.
DETOUR = 1.4
P90_MARGIN = 1.2      # worst-case (1 in 10) return ~20% slower than typical (plan example: 40 vs 33 min) until real ranges exist
PICKUP_WAIT_MIN = 5   # waiting for the auto/cab to arrive


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance between (lat, lng) points."""
    la1, lo1, la2, lo2 = map(radians, (*a, *b))
    h = sin((la2 - la1) / 2) ** 2 + cos(la1) * cos(la2) * sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * asin(sqrt(h))


def road_km(a, b) -> float:
    return km(a, b) * DETOUR


def zone_radius_km(one_way_min: float, kmph: float) -> float:
    """Straight-line radius of the estimated curfew zone (circle fallback when there is no ORS key)."""
    return max(0.0, (one_way_min - PICKUP_WAIT_MIN) * kmph / 60 / DETOUR)
