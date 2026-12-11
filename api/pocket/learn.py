"""F28 cleaning, F29 crowd level, F31 collaborative filtering."""
import numpy as np


def clean_trips(trips: list[dict]) -> list[dict]:
    """Drop impossible records: fare > 3x prediction, or city trip faster than 60 km/h. Missing fares are kept."""
    return [t for t in trips
            if (t.get("fare") is None or not t.get("predicted_fare") or t["fare"] <= 3 * t["predicted_fare"])
            and t["minutes"] > 0 and t["km"] / (t["minutes"] / 60) <= 60]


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
    return [int(i) for i in np.argsort(-score)[:k] if np.isfinite(score[i]) and score[i] > 0]  # no signal, no pick


def picks(reviews: list[dict], me: str, places: list[dict], moods: list[str], k: int = 5) -> tuple[list[int], str]:
    """F31: places liked by students with similar ratings; new users get places matching their usual moods.
    reviews = [{user_id, place_id, rating}]; places = [{id, tags}]. Returns (place ids, basis)."""
    users = sorted({r["user_id"] for r in reviews} | {me})
    ids = [p["id"] for p in places]
    if me in {r["user_id"] for r in reviews} and len(users) > 1:
        m = np.zeros((len(users), len(ids)))
        col = {pid: j for j, pid in enumerate(ids)}
        for r in reviews:
            if r["place_id"] in col:
                m[users.index(r["user_id"]), col[r["place_id"]]] = r["rating"]
        got = [ids[i] for i in recommend(m, users.index(me), k)]
        if got:
            return got, "similar"
    if moods:
        want = set(moods)
        return [p["id"] for p in places if want & set(p.get("tags") or [])][:k], "tags"
    return [], "none"
