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
  return { amount: a ? Number(a[1].replace(/,/g, '')) : bareAmount(text), payee: w ? w[1].trim() : null }
}

/** A line that is only an amount (OCR often drops or garbles the ₹ sign). Tesseract reads a big "₹" as 3 or 2:
 *  "₹1,250.50" → "31,250.50". Above ₹20,000 (not a student outing) that leading digit is taken as the misread ₹.
 *  ponytail: heuristic; the user always confirms the amount before saving. */
export function bareAmount(text: string): number | null {
  const m = /^\s*[^\d\s]?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{2})|\d{1,3}(?:,\d{2,3})+)\s*$/m.exec(text)
  if (!m) return null
  let s = m[1].replace(/,/g, '')
  if (Number(s) > 20000 && /^[23]/.test(s)) s = s.slice(1)
  return Number(s)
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
    if (amt <= 0) break // balances that don't add up to zero: settle what can be, never loop forever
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

/**
 * Splits `total` rupees in proportion to `weights`, exact to the paisa (largest remainder),
 * so the parts always add up to the bill. Every split mode is a weighting:
 * equal = 1 each, shares = the share counts, percent = the percentages, bill items = each person's item subtotal
 * (tax and service then fall in proportion to what each person ordered, as F22 asks).
 */
export function allocate(total: number, weights: Record<string, number>): Record<string, number> {
  const paise = Math.round(total * 100)
  const w = Object.entries(weights).filter(([, x]) => x > 0)
  const sum = w.reduce((a, [, x]) => a + x, 0)
  if (!sum || paise <= 0) return {}
  const raw = w.map(([p, x]) => [p, (paise * x) / sum] as const)
  const out = Object.fromEntries(raw.map(([p, x]) => [p, Math.floor(x)]))
  let left = paise - Object.values(out).reduce((a, b) => a + b, 0)
  for (const [p] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1) || a[0].localeCompare(b[0]))) {
    if (left-- <= 0) break
    out[p] += 1
  }
  return Object.fromEntries(Object.entries(out).map(([p, x]) => [p, x / 100]))
}

/** Each person's item subtotal; an item shared by several people is divided between them. */
export function itemWeights(items: { price: number; users: string[] }[]): Record<string, number> {
  const w: Record<string, number> = {}
  for (const it of items) for (const u of it.users) w[u] = (w[u] ?? 0) + it.price / it.users.length
  return w
}

export const inr = (x: number) => `₹${x.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** CSV for F26 export; quotes every cell so commas in descriptions are safe. */
/** A typed description like =HYPERLINK(...) would run as a formula in Excel/Sheets: text starting with = + - @ gets a ' first. */
export const toCsv = (rows: (string | number)[][]) =>
  rows.map((r) => r.map((c) => {
    const t = typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? `'${c}` : String(c)
    return `"${t.replace(/"/g, '""')}"`
  }).join(',')).join('\n')

/** Bill total from a scan: the printed total when there is one, else items + tax/service − discount. */
export function billTotal(items: [string, number][], extras: Record<string, number>): number {
  const total = Object.entries(extras).find(([k]) => /^(grand )?total|net amount|amount payable/.test(k) && !/sub/.test(k))
  if (total) return total[1]
  const add = Object.entries(extras).reduce((a, [k, v]) => a + (/discount/.test(k) ? -v : /round/.test(k) ? 0 : v), 0)
  return Math.round((items.reduce((a, [, p]) => a + p, 0) + add) * 100) / 100
}
