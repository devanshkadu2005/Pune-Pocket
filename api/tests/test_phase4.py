"""Phase 4: late risk, live guardian numbers, Web Push sending."""
import base64
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import http_ece
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from pywebpush import WebPushException

import main
from pocket import outing, push, transport

VIT = (18.4636, 73.8682)
FC = (18.5236, 73.8410)
H = 60
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()  # noqa: E731


def test_range_risk_bands():
    # leaving with exactly the 1-in-10 worst time left -> 10% risk (the amber boundary)
    assert transport.range_risk(33, 40, 40)[0] == pytest.approx(0.10, abs=0.001)
    assert transport.range_risk(33, 40, 60)[1] == "green"
    assert transport.range_risk(33, 40, 30)[1] == "red"
    # samples still win when they exist: plan example, 3 of 20 trips over 35 min -> 15% amber
    assert transport.late_risk([30] * 17 + [40] * 3, 35) == (0.15, "amber")


def test_guardian_from_fc_road():
    calm = outing.guardian(FC, VIT, now_min=20 * H, curfew_min=21 * H + 30)
    assert calm["level"] == "green" and calm["minutes_left"] == 90 and not calm["measured"]
    assert calm["leave_by"] == 21 * H + 30 - outing.BUFFER - calm["p90_min"]
    assert calm["p90_min"] > calm["typical_min"] > 20
    tight = outing.guardian(FC, VIT, now_min=21 * H, curfew_min=21 * H + 30)
    assert tight["level"] == "red" and tight["risk"] > calm["risk"]
    wet = outing.guardian(FC, VIT, now_min=20 * H, curfew_min=21 * H + 30, rain=True)
    assert wet["leave_by"] < calm["leave_by"] - transport.RAIN_LEAVE_EARLIER_MIN and (wet["mix"] or {}).get("bike", 0) == 0


class _Inbox(BaseHTTPRequestHandler):
    got = []

    def do_POST(self):
        _Inbox.got.append(({k.lower(): v for k, v in self.headers.items()}, self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(201)
        self.end_headers()

    def log_message(self, *a):
        pass


def test_push_is_really_encrypted_and_signed():
    """Send through pywebpush to a local fake push service, then decrypt as the phone would."""
    srv = HTTPServer(("127.0.0.1", 0), _Inbox)
    threading.Thread(target=srv.handle_request, daemon=True).start()
    phone = ec.generate_private_key(ec.SECP256R1())
    auth = os.urandom(16)
    keys = {"p256dh": b64(phone.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)),
            "auth": b64(auth)}
    priv, pub = push.make_keys()
    row = {"endpoint": f"http://127.0.0.1:{srv.server_port}/push/abc", "keys": keys,
           "title": "Leave in 15 minutes", "body": "Leave by 20:39 to make curfew.", "url": "/#/room/x"}
    assert push.send_due([row], priv, "mailto:test@example.invalid") == (1, [], 0)
    headers, body = _Inbox.got[-1]
    assert f"k={pub}" in headers["authorization"] and headers["ttl"] == str(push.TTL_S)
    plain = http_ece.decrypt(body, private_key=phone, auth_secret=auth, version="aes128gcm")
    assert json.loads(plain) == {"title": row["title"], "body": row["body"], "url": row["url"]}


def test_push_forgets_dead_subscriptions():
    class Resp:
        def __init__(self, code):
            self.status_code, self.text, self.headers = code, "", {}

    def send(sub, data, **kw):
        if sub["endpoint"] == "down":
            raise ConnectionError("refused")
        code = {"gone": 410, "busy": 503}.get(sub["endpoint"])
        if code:
            raise WebPushException("push failed", response=Resp(code))
    rows = [{"endpoint": e, "keys": {}, "title": "t", "body": "b", "url": "u"} for e in ("down", "ok", "gone", "busy")]
    assert push.send_due(rows, "k", "mailto:x", send=send) == (1, ["gone"], 2)   # one dead phone doesn't stop the rest


def test_api_guardian_and_unconfigured_server():
    c = TestClient(main.app)
    r = c.post("/guardian", json={"here": list(FC), "hostel": list(VIT), "now_min": 1200, "curfew_min": 1290})
    assert r.status_code == 200 and r.json()["level"] == "green"
    main.SUPABASE_URL, main.SERVICE_KEY = "", ""
    assert c.post("/alerts/run").status_code == 503
    assert c.post("/account/delete", headers={"Authorization": "Bearer x"}).status_code == 503
