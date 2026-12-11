"""F16/F19/F35 end to end on the LOCAL stack: database schedule -> API -> encrypted Web Push -> a fake phone.

Needs: `npx supabase start`, and the API running with api/.env loaded and reachable from Docker:
  cd api && set -a && . ./.env && set +a && python -m uvicorn main:app --host 0.0.0.0 --port 8000
The fake phone is a local HTTP server that decrypts what the API pushes, exactly as a browser would.
"""
import base64
import json
import os
import subprocess
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import http_ece
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from sb import call, signup

API = "http://127.0.0.1:8000"
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()  # noqa: E731
inbox: dict[str, list[dict]] = {}
phones = {}


class Phone(BaseHTTPRequestHandler):
    def do_POST(self):
        who = self.path.strip("/")
        body = self.rfile.read(int(self.headers["Content-Length"]))
        key, auth = phones[who]
        inbox.setdefault(who, []).append(json.loads(http_ece.decrypt(body, private_key=key, auth_secret=auth, version="aes128gcm")))
        self.send_response(201)
        self.end_headers()

    def log_message(self, *a):
        pass


def subscribe(token, who, port):
    key, auth = ec.generate_private_key(ec.SECP256R1()), os.urandom(16)
    phones[who] = (key, auth)
    p256dh = b64(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    s, _ = call("POST", "/rest/v1/push_subscriptions", token,
                {"endpoint": f"http://127.0.0.1:{port}/{who}", "keys": {"p256dh": p256dh, "auth": b64(auth)}})
    assert s == 201, s


def api(path, token=None):
    req = urllib.request.Request(API + path, b"{}", {"Content-Type": "application/json",
                                                       **({"Authorization": f"Bearer {token}"} if token else {})}, method="POST")
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def wait_for(cond, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        time.sleep(1)
    return False


srv = ThreadingHTTPServer(("127.0.0.1", 0), Phone)
threading.Thread(target=srv.serve_forever, daemon=True).start()
port = srv.server_port

(ta, a), (tb, b) = signup("asha"), signup("bilal")
s, room = call("POST", "/rest/v1/rooms", ta, {"title": "alerts test"})
rid = room[0]["id"]
for tok, uid in ((ta, a), (tb, b)):
    assert call("POST", "/rest/v1/room_members", tok, {"room_id": rid, "user_id": uid})[0] == 201
leave_by = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 10 * 60))
assert call("POST", "/rest/v1/plans", ta, {"room_id": rid, "stops": [], "leave_by": leave_by})[0] == 201
assert call("PATCH", f"/rest/v1/rooms?id=eq.{rid}", ta, {"status": "active"})[0] == 200
subscribe(ta, "asha", port)
subscribe(tb, "bilal", port)

# a signed-in user can't read the alert queue (it holds everyone's push endpoints)
assert call("POST", "/rest/v1/rpc/due_alerts", tb, {})[0] in (401, 403, 404), "due_alerts must be server-only"

# 1) the API sends what's due: leave-by is 10 min away -> "30 min" and "15 min" alerts for both
s, out = api("/alerts/run")
assert s == 200 and out["sent"] >= 4, out
assert wait_for(lambda: len(inbox.get("bilal", [])) == 2, 5), inbox
assert {m["title"] for m in inbox["bilal"]} == {"Leave in 30 minutes", "Leave in 15 minutes"}, inbox["bilal"]
assert inbox["bilal"][0]["url"] == f"/#/room/{rid}"
time.sleep(6)
assert api("/alerts/run")[0] == 200
assert len(inbox["bilal"]) == 2, "each alert only once"

# 2) the database's own schedule (pg_cron + pg_net) delivers an SOS without anyone calling the API
here = os.path.dirname(os.path.abspath(__file__))
subprocess.run(["docker", "exec", "-i", "supabase_db_pune-pocket", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1",
                "-v", "api_url=http://host.docker.internal:8000", "-q"],
               stdin=open(os.path.join(here, "..", "deploy", "alerts_cron.sql"), "rb"), check=True, capture_output=True)
try:
    assert call("POST", "/rest/v1/sos_alerts", tb, {"room_id": rid, "pos": "SRID=4326;POINT(73.841 18.5236)"})[0] == 201
    assert wait_for(lambda: any(m["title"] == "SOS from bilal" for m in inbox.get("asha", [])), 90), \
        ("no SOS push within 90 s via pg_cron", inbox.get("asha"))
    assert not any(m["title"].startswith("SOS") for m in inbox.get("bilal", [])), "the sender isn't alerted about their own SOS"
finally:
    subprocess.run(["docker", "exec", "supabase_db_pune-pocket", "psql", "-U", "postgres", "-qc",
                    "select cron.unschedule('pune-pocket-alerts')"], capture_output=True)

# 3) delete my account: needs the caller's own token; the outing stays with the organiser
assert api("/account/delete", "not-a-token")[0] == 401
s, out = api("/account/delete", tb)
assert s == 200 and out == {"deleted": True}, (s, out)
s, names = call("POST", "/rest/v1/rpc/room_member_names", ta, {"rid": rid})
assert [n["name"] for n in names] == ["asha"], names
assert call("GET", f"/rest/v1/sos_alerts?room_id=eq.{rid}", ta)[1] == [], "the deleted user's SOS went with them"
srv.shutdown()
print("LIVE ALERT CHECKS PASSED (pg_cron -> API -> encrypted push; account deletion)")
