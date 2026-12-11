"""Tiny client for the LOCAL Supabase stack (login + REST), shared by live_rls.py and demo_friends.py.
The anon key is the public demo key every local Supabase install uses; it is not a secret."""
import json
import secrets
import urllib.error
import urllib.request

URL = "http://127.0.0.1:54321"
ANON = ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9."
        "CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0")


def call(method, path, token=None, body=None):
    h = {"apikey": ANON, "Content-Type": "application/json", "Prefer": "return=representation",
         "Authorization": f"Bearer {token or ANON}"}
    req = urllib.request.Request(URL + path, json.dumps(body).encode() if body is not None else None, h, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def signup(name):
    s, j = call("POST", "/auth/v1/signup", body={"email": f"{name}-{secrets.token_hex(4)}@test.local",
                                                 "password": secrets.token_urlsafe(16), "data": {"name": name}})
    assert s == 200 and j.get("access_token"), (s, j)
    return j["access_token"], j["user"]["id"]
