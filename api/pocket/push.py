"""F16 alerts as Web Push. The database decides what is due (due_alerts(), each alert once); this only sends.
Run every minute by pg_cron calling POST /alerts/run (supabase/deploy/alerts_cron.sql)."""
import json

from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid01, b64urlencode
from pywebpush import WebPushException, webpush

GONE = (404, 410)   # the phone unsubscribed or the app was uninstalled: forget the subscription
TTL_S = 600         # a phone that's offline still gets the alert if it comes back within 10 min


def send_due(rows, vapid_key, subject, send=webpush):
    """rows from due_alerts(). Returns (sent, endpoints to delete, failed)."""
    sent, gone, failed = 0, [], 0
    for r in rows:
        try:
            send({"endpoint": r["endpoint"], "keys": r["keys"]},
                 json.dumps({"title": r["title"], "body": r["body"], "url": r["url"]}),
                 vapid_private_key=vapid_key, vapid_claims={"sub": subject}, ttl=TTL_S, timeout=10)
            sent += 1
        except WebPushException as e:
            if e.status_code in GONE:
                gone.append(r["endpoint"])
            else:
                failed += 1
        except Exception:  # unreachable push service, timeout: skip this phone, keep sending to the rest
            failed += 1
    return sent, gone, failed


def make_keys() -> tuple[str, str]:
    """(private key for the API's VAPID_PRIVATE_KEY, public key for the web app's VITE_VAPID_PUBLIC_KEY)."""
    v = Vapid01()
    v.generate_keys()
    private = b64urlencode(v.private_key.private_numbers().private_value.to_bytes(32, "big"))
    public = b64urlencode(v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    return private, public


if __name__ == "__main__":   # python -m pocket.push  -> a fresh key pair
    priv, pub = make_keys()
    print(f"VAPID_PRIVATE_KEY={priv}\nVITE_VAPID_PUBLIC_KEY={pub}")
