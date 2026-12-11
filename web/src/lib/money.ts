// Runs on the phone (OCR happens on-device), so these mirror api/pocket/money.py. Keep the two in sync.
const ITEM = /^(.*?[A-Za-z].*?)\s+(\d{1,6}(?:\.\d{1,2})?)\s*$/
const SKIP = /total|tax|gst|cgst|sgst|service|round|discount|subtotal/i

export function parseBill(text: string) {
  const items: [string, number][] = []
  const extras: Record<string, number> = {}
  for (const line of text.split('\n')) {
    const m = ITEM.exec(line.trim())
    if (!m) continue
    const name = m[1].replace(/^[ .:-]+|[ .:-]+$/g, '')
    if (SKIP.test(name)) extras[name.toLowerCase()] = Number(m[2])
    else items.push([name, Number(m[2])])
  }
  return { items, extras }
}

export function parseUpi(text: string): { amount: number | null; payee: string | null } {
  const a = /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/.exec(text)
  const w = /(?:paid to|to)\s*[:-]?\s*([A-Za-z][A-Za-z .]{1,40})/i.exec(text)
  return { amount: a ? Number(a[1].replace(/,/g, '')) : null, payee: w ? w[1].trim() : null }
}

/** balance = paid - share in paise (integers avoid float drift). Biggest debtor pays biggest creditor. */
export function settle(balance: Record<string, number>): { from: string; to: string; amount: number }[] {
  const bal = new Map(Object.entries(balance).map(([p, v]) => [p, Math.round(v * 100)] as const).filter(([, v]) => v))
  const out: { from: string; to: string; amount: number }[] = []
  while (bal.size) {
    const e = [...bal.entries()]
    const [d] = e.reduce((a, b) => (b[1] < a[1] ? b : a))
    const [c] = e.reduce((a, b) => (b[1] > a[1] ? b : a))
    const amt = Math.min(-bal.get(d)!, bal.get(c)!)
    out.push({ from: d, to: c, amount: amt / 100 })
    for (const [p, delta] of [[d, amt], [c, -amt]] as const) {
      const v = bal.get(p)! + delta
      if (v) bal.set(p, v)
      else bal.delete(p)
    }
  }
  return out
}

/** Opens the user's UPI app with the amount filled in (F24). */
export const upiLink = (vpa: string, name: string, amount: number, note = 'Pune Pocket') =>
  `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(name)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`
