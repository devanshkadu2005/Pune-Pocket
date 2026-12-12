"""F21/F22 OCR text parsing, F23 splits, F24/F25 settle-up."""
import re

_ITEM = re.compile(r"^(?P<name>.*?[A-Za-z].*?)\s+(?P<price>\d{1,6}(?:\.\d{1,2})?)\s*$")
_SKIP = re.compile(r"total|tax|gst|cgst|sgst|service|round|discount|subtotal", re.I)


def parse_bill(text: str) -> tuple[list[tuple[str, float]], dict[str, float]]:
    """Lines ending in a price become items; tax/service/total lines are returned separately."""
    items, extras = [], {}
    for line in text.splitlines():
        m = _ITEM.match(line.strip())
        if not m:
            continue
        name, price = m["name"].strip(" .:-"), float(m["price"])
        if _SKIP.search(name):
            extras[name.lower()] = price
        else:
            items.append((name, price))
    return items, extras


def parse_upi(text: str) -> tuple[float | None, str | None]:
    """Rupee amount and the name after 'Paid to' (or 'To')."""
    amt = re.search(r"(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)", text)
    who = re.search(r"(?:paid to|to)\s*[:\-]?\s*([A-Za-z][A-Za-z .]{1,40})", text, re.I)
    return (float(amt[1].replace(",", "")) if amt else bare_amount(text), who[1].strip() if who else None)


def bare_amount(text: str) -> float | None:
    """Same rule as web/src/lib/money.ts bareAmount: a line that is only an amount; OCR reads a big ₹ as 3 or 2,
    so above ₹20,000 that leading digit is dropped. ponytail: heuristic, the user confirms the amount."""
    m = re.search(r"^\s*[^\d\s]?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{2})|\d{1,3}(?:,\d{2,3})+)\s*$", text, re.M)
    if not m:
        return None
    s = m[1].replace(",", "")
    if float(s) > 20000 and s[0] in "23":
        s = s[1:]
    return float(s)


def split_bill(claims: dict[str, list[float]], extras_total: float) -> dict[str, float]:
    """Each person's item total plus tax/service in proportion to what they ordered."""
    sub = {p: sum(v) for p, v in claims.items()}
    grand = sum(sub.values())
    return {p: round(s + (extras_total * s / grand if grand else 0), 2) for p, s in sub.items()}


def equal_split(amount: float, people: list[str]) -> dict[str, float]:
    """Equal shares in paise; leftover paise go to the first people so the sum is exact."""
    paise = round(amount * 100)
    base, extra = divmod(paise, len(people))
    return {p: (base + (i < extra)) / 100 for i, p in enumerate(people)}


def settle(balance: dict[str, float]) -> list[tuple[str, str, float]]:
    """balance = paid - share (positive: is owed). Biggest debtor pays biggest creditor, repeat."""
    bal = {p: round(v * 100) for p, v in balance.items() if round(v * 100)}
    out = []
    while bal:
        d = min(bal, key=bal.get)
        c = max(bal, key=bal.get)
        amt = min(-bal[d], bal[c])
        if amt <= 0:  # balances that don't add up to zero: settle what can be, never loop forever
            break
        out.append((d, c, amt / 100))
        bal[d] += amt
        bal[c] -= amt
        bal = {p: v for p, v in bal.items() if v}
    return out
