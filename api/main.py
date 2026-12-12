"""Thin HTTP layer over pocket/*. Pure logic lives in the package; nothing here holds state."""
import os
import threading
import time
from typing import Annotated

import httpx

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from pocket import group, learn, money, outing, planner, push, transport

app = FastAPI(title="Pune Pocket logic service")


@app.exception_handler(RequestValidationError)
async def bad_request(_: Request, e: RequestValidationError):
    """422 that says which field is wrong without echoing the input back (NaN in the echo crashed the default handler)."""
    return JSONResponse({"detail": [{"loc": x.get("loc"), "msg": x.get("msg")} for x in e.errors()]}, status_code=422)
app.add_middleware(CORSMiddleware, allow_methods=["*"], allow_headers=["*"],
                   allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:5173").split(","))


def _env(name: str, default: str = "") -> str:
    """A setting, with the .env.example placeholders (PASTE_..._HERE) treated as not set."""
    v = os.environ.get(name, default)
    return default if "PASTE_" in v else v


ORS_KEY = _env("ORS_API_KEY") or None
SUPABASE_URL = _env("SUPABASE_URL").rstrip("/")
SERVICE_KEY = _env("SUPABASE_SERVICE_ROLE_KEY")
VAPID_KEY = _env("VAPID_PRIVATE_KEY")
VAPID_SUBJECT = _env("VAPID_SUBJECT", "mailto:team@pune-pocket.invalid")


def _service():
    if not (SUPABASE_URL and SERVICE_KEY):
        raise HTTPException(503, "Server is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY")
    return {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}


@app.get("/health")
def health():
    return {"ok": True}


class In(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)   # NaN/Infinity in a request crashed the maths (500); now a 422


class MixIn(In):
    people: int
    cost: dict[str, float]


@app.post("/vehicle-mix")
def vehicle_mix(b: MixIn):
    return group.vehicle_mix(b.people, b.cost)


class RiskIn(In):
    trip_minutes: list[float]
    minutes_left: float


@app.post("/late-risk")
def late_risk(b: RiskIn):
    risk, level = transport.late_risk(b.trip_minutes, b.minutes_left)
    return {"risk": risk, "level": level}


class ZoneIn(In):
    minutes_to_curfew: float
    buffer: float = 15
    stay: float


@app.post("/curfew-zone")
def curfew_zone(b: ZoneIn):
    return {"one_way_minutes": transport.one_way_limit(b.minutes_to_curfew, b.buffer, b.stay)}


class SettleIn(In):
    balance: dict[str, Annotated[float, Field(ge=-1e7, le=1e7)]] = Field(max_length=100)   # a group, not a city: 20,000 people hung the server


@app.post("/settle")
def settle(b: SettleIn):
    return [{"from": d, "to": c, "amount": a} for d, c, a in money.settle(b.balance)]


class PlanIn(In):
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


class ReachIn(In):
    places: list[dict]
    there_min: dict[str, float]
    back_p90_min: dict[str, float]
    now: float
    curfew: float
    buffer: float = 15


@app.post("/reachable")
def reachable(b: ReachIn):
    return [p["id"] for p in planner.reachable(b.places, b.there_min, b.back_p90_min, b.now, b.curfew, b.buffer)]


class TransportIn(In):
    people: int
    km: float
    models: dict[str, dict[str, float]]
    rain: bool = False
    night: bool = False
    metro: dict[str, float] | None = None


@app.post("/transport-options")
def transport_options(b: TransportIn):
    return transport.group_options(b.people, b.km, b.models, b.rain, b.night, b.metro)


class Hours(In):
    weekday: int = Field(ge=0, le=6)
    opens: str
    closes: str


class PlaceIn(In):
    id: int
    name: str
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    tags: list[str] = []
    price_min: float | None = None
    stay_min: int | None = None
    hours: list[Hours] = []


class CurfewMapIn(In):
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


class OutingIn(In):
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


class GuardianIn(In):
    here: tuple[float, float]
    hostel: tuple[float, float]
    now_min: float = Field(ge=0, le=48 * 60)
    curfew_min: float = Field(ge=0, le=48 * 60)
    place_name: str | None = None
    people: int = Field(4, ge=1, le=20)
    rain: bool = False


@app.post("/guardian")
def guardian(b: GuardianIn):
    return outing.guardian(b.here, b.hostel, b.now_min, b.curfew_min, b.place_name, b.people, b.rain)


_alerts_lock, _alerts_last = threading.Lock(), [0.0]
ALERTS_MIN_GAP_S = 5


@app.post("/alerts/run")
def run_alerts():
    """Send every due alert. Safe to call any time (each alert goes out once), so the cron job and an
    SOS button can both poke it; a short gap stops it being hammered."""
    headers = _service()
    if not VAPID_KEY:
        raise HTTPException(503, "Server is missing VAPID_PRIVATE_KEY")
    if time.monotonic() - _alerts_last[0] < ALERTS_MIN_GAP_S or not _alerts_lock.acquire(blocking=False):
        return {"skipped": True}
    try:
        _alerts_last[0] = time.monotonic()
        r = httpx.post(f"{SUPABASE_URL}/rest/v1/rpc/due_alerts", headers=headers, json={}, timeout=15)
        r.raise_for_status()
        sent, gone, failed = push.send_due(r.json(), VAPID_KEY, VAPID_SUBJECT)
        for endpoint in gone:
            httpx.delete(f"{SUPABASE_URL}/rest/v1/push_subscriptions", headers=headers, params={"endpoint": f"eq.{endpoint}"})
        return {"sent": sent, "removed": len(gone), "failed": failed}
    finally:
        _alerts_lock.release()


def _user(authorization: str) -> str:
    """The signed-in caller's id, checked with Supabase (never trusted from the request body)."""
    _service()
    me = httpx.get(f"{SUPABASE_URL}/auth/v1/user", headers={"apikey": SERVICE_KEY, "Authorization": authorization}, timeout=10)
    if me.status_code != 200:
        raise HTTPException(401, "Sign in again")
    return me.json()["id"]


@app.post("/picks")
def picks(authorization: str = Header()):
    """F31 "students like you" picks from approved ratings (plus my own); new users get picks from their moods."""
    uid, h = _user(authorization), _service()
    get = lambda q: httpx.get(f"{SUPABASE_URL}/rest/v1/{q}", headers=h, timeout=10).json()  # noqa: E731
    reviews = get(f"reviews?select=user_id,place_id,rating&or=(approved.eq.true,user_id.eq.{uid})")
    places = get("places?select=id,tags")
    moods = [p["mood"] for p in get(f"private_prefs?select=mood&user_id=eq.{uid}")]
    ids, basis = learn.picks(reviews, uid, places, moods)
    return {"place_ids": ids, "basis": basis}


def _owes_money(uid: str, authorization: str) -> bool:
    """Same rule as the database's hand_over_on_delete: any open balance in any group blocks deletion. Asked as the user."""
    h = {"apikey": SERVICE_KEY, "Authorization": authorization}
    for g in httpx.post(f"{SUPABASE_URL}/rest/v1/rpc/my_groups", headers=h, json={}, timeout=10).json():
        r = httpx.post(f"{SUPABASE_URL}/rest/v1/rpc/group_balances", headers=h, json={"gid": g["id"]}, timeout=10)
        if any(b["user_id"] == uid and abs(float(b["net"])) >= 0.01 for b in r.json()):
            return True
    return False


@app.post("/account/delete")
def delete_account(authorization: str = Header()):
    """F35: delete the caller's account and data. Supabase only allows this with the service key, so it lives here."""
    headers = _service()
    try:
        uid = _user(authorization)
    except HTTPException:
        raise HTTPException(401, "Sign in again to delete your account")
    r = httpx.delete(f"{SUPABASE_URL}/auth/v1/admin/users/{uid}", headers=headers, timeout=15)
    if r.status_code >= 400:
        if _owes_money(uid, authorization):
            raise HTTPException(409, "Settle up first: you still owe or are owed money in a group.")
        raise HTTPException(502, "Couldn't delete your account just now. Try again in a minute.")
    return {"deleted": True}
