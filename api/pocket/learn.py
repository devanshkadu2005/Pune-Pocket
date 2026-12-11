"""F28 cleaning, F29 crowd level, F31 collaborative filtering."""
import numpy as np


def clean_trips(trips: list[dict]) -> list[dict]:
    """Drop impossible records: fare > 3x prediction, or city trip faster than 60 km/h."""
    return [t for t in trips
            if t["fare"] <= 3 * t["predicted_fare"] and t["km"] / (t["minutes"] / 60) <= 60]


def crowd_level(reports: list[tuple[float, float]]) -> float | None:
    """reports = (busy 1-5, age_days). Weight halves every 14 days."""
    if not reports:
        return None
    w = [0.5 ** (age / 14) for _, age in reports]
    return sum(b * x for (b, _), x in zip(reports, w)) / sum(w)


def recommend(ratings: np.ndarray, user: int, k: int = 3) -> list[int]:
    """ratings: users x places (0 = unrated). Item-item cosine similarity; returns top-k unrated place indexes."""
    norm = np.linalg.norm(ratings, axis=0)
    norm[norm == 0] = 1
    sim = (ratings.T @ ratings) / np.outer(norm, norm)
    np.fill_diagonal(sim, 0)
    mine = ratings[user]
    score = sim @ mine
    score[mine > 0] = -np.inf
    return [int(i) for i in np.argsort(-score)[:k] if np.isfinite(score[i])]
