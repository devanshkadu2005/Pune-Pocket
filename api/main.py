"""Thin HTTP layer over pocket/*. Pure logic lives in the package; nothing here holds state."""
import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from pocket import group, money, outing, planner, transport

app = FastAPI(title="Pune Pocket logic service")
app.add_middleware(CORSMiddleware, allow_methods=["*"], allow_headers=["*"],
                   allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(","))
ORS_KEY = os.environ.get("ORS_API_KEY") or None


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


class Hours(BaseModel):
    weekday: int = Field(ge=0, le=6)
    opens: str
    closes: str


class PlaceIn(BaseModel):
    id: int
    name: str
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    tags: list[str] = []
    price_min: float | None = None
    stay_min: int | None = None
    hours: list[Hours] = []


class CurfewMapIn(BaseModel):
    origin: tuple[float, float]
    places: list[PlaceIn] = Field(max_length=200)
    now_min: float = Field(ge=0, le=48 * 60)
    curfew_min: float = Field(ge=0, le=48 * 60)
    stay: float = Field(90, ge=0, le=600)
    people: int = Field(4, ge=1, le=20)
    rain: bool = False


@app.post("/curfew-map")
def curfew_map(b: CurfewMapIn):
    return outing.curfew_map(b.origin, [p.model_dump() for p in b.places], b.now_min, b.curfew_min,
                             b.stay, b.people, b.rain, ORS_KEY)


class OutingIn(BaseModel):
    origin: tuple[float, float]
    places: list[PlaceIn] = Field(max_length=200)
    winner_id: int
    people: int = Field(ge=1, le=20)
    budget: float = Field(ge=0, le=100000)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    start_min: float = Field(ge=0, le=48 * 60)
    curfew_min: float = Field(ge=0, le=48 * 60)
    food: str = "any"
    moods: list[str] = []
    walk_limit_m: float | None = None
    rain: bool | None = None   # None = ask the forecast


@app.post("/plan-outing")
def plan_outing(b: OutingIn):
    try:
        return outing.plan_outing(b.origin, [p.model_dump() for p in b.places], b.winner_id, b.people, b.budget,
                                  b.date, b.start_min, b.curfew_min, b.food, b.moods, b.walk_limit_m, b.rain)
    except ValueError as e:
        raise HTTPException(422, str(e))
