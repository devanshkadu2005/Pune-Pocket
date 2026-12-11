"""Thin HTTP layer over pocket/*. Pure logic lives in the package; nothing here holds state."""
from fastapi import FastAPI
from pydantic import BaseModel

from pocket import group, money, planner, transport

app = FastAPI(title="Pune Pocket logic service")


@app.get("/health")
def health():
    return {"ok": True}


class MixIn(BaseModel):
    people: int
    cost: dict[str, float]


@app.post("/vehicle-mix")
def vehicle_mix(b: MixIn):
    return group.vehicle_mix(b.people, b.cost)


class RiskIn(BaseModel):
    trip_minutes: list[float]
    minutes_left: float


@app.post("/late-risk")
def late_risk(b: RiskIn):
    risk, level = transport.late_risk(b.trip_minutes, b.minutes_left)
    return {"risk": risk, "level": level}


class ZoneIn(BaseModel):
    minutes_to_curfew: float
    buffer: float = 15
    stay: float


@app.post("/curfew-zone")
def curfew_zone(b: ZoneIn):
    return {"one_way_minutes": transport.one_way_limit(b.minutes_to_curfew, b.buffer, b.stay)}


class SettleIn(BaseModel):
    balance: dict[str, float]


@app.post("/settle")
def settle(b: SettleIn):
    return [{"from": d, "to": c, "amount": a} for d, c, a in money.settle(b.balance)]


class PlanIn(BaseModel):
    places: list[dict]          # {id, value, stay, cost, opens, closes, tags, walk_m?}; times = minutes after midnight
    travel: dict[str, dict[str, float]]
    budget: float
    start: float
    deadline: float
    food: str = "any"
    moods: list[str] = []
    walk_limit_m: float | None = None


@app.post("/plan")
def make_plan(b: PlanIn):
    stops, home = planner.plan(b.places, b.travel, b.budget, b.start, b.deadline, b.food, b.moods, b.walk_limit_m)
    return {"stops": [p["id"] for p in stops], "home_at": home}


class ReachIn(BaseModel):
    places: list[dict]
    there_min: dict[str, float]
    back_p90_min: dict[str, float]
    now: float
    curfew: float
    buffer: float = 15


@app.post("/reachable")
def reachable(b: ReachIn):
    return [p["id"] for p in planner.reachable(b.places, b.there_min, b.back_p90_min, b.now, b.curfew, b.buffer)]


class TransportIn(BaseModel):
    people: int
    km: float
    models: dict[str, dict[str, float]]
    rain: bool = False
    night: bool = False
    metro: dict[str, float] | None = None


@app.post("/transport-options")
def transport_options(b: TransportIn):
    return transport.group_options(b.people, b.km, b.models, b.rain, b.night, b.metro)
