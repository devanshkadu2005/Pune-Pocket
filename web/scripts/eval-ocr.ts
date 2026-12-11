// Phase 7 OCR evaluation (UPI scan + bill scan rows). Runs the same Tesseract.js + parsers the phone uses.
//   node web/scripts/eval-ocr.ts [data/ocr_test_set.csv]     (Node 24 runs TypeScript directly)
// Images live next to the CSV in data/ocr/<file>. Writes data/ocr_results.json for `python -m pocket.evaluate`.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createWorker } from 'tesseract.js'
import { parseBill, parseUpi } from '../src/lib/money.ts'

const csvPath = process.argv[2] ?? join(import.meta.dirname, '../../data/ocr_test_set.csv')
const [head, ...lines] = readFileSync(csvPath, 'utf8').trim().split(/\r?\n/)
const cols = head.split(',')
// ponytail: simple CSV split; true_items_json must use ; between items if it contains commas (see data/README.md)
const rows = lines.filter((l) => l.trim()).map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v.trim()])))
const norm = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z]/g, '')
const out = { upi: { n: 0, amount_ok: 0, payee_ok: 0 }, bill: { n: 0, items: 0, items_ok: 0 }, misses: [] as string[] }

const worker = await createWorker('eng')
for (const r of rows) {
  const text = (await worker.recognize(join(dirname(csvPath), 'ocr', r.file))).data.text
  if (r.kind === 'upi') {
    const got = parseUpi(text)
    out.upi.n++
    const okA = got.amount === Number(r.true_amount_inr)
    const okP = norm(got.payee).includes(norm(r.true_payee)) && norm(r.true_payee) !== ''
    out.upi.amount_ok += Number(okA)
    out.upi.payee_ok += Number(okP)
    if (!okA || !okP) out.misses.push(`${r.file}: read ₹${got.amount} / ${got.payee}`)
  } else {
    const truth: [string, number][] = JSON.parse(r.true_items_json.replace(/;/g, ','))
    const got = parseBill(text).items
    out.bill.n++
    out.bill.items += truth.length
    for (const [name, price] of truth) {
      const hit = got.some(([n, p]) => p === price && norm(n).includes(norm(name).slice(0, 5)))
      out.bill.items_ok += Number(hit)
      if (!hit) out.misses.push(`${r.file}: missed ${name} ${price}`)
    }
  }
}
await worker.terminate()
const dest = join(dirname(csvPath), 'ocr_results.json')
writeFileSync(dest, JSON.stringify(out, null, 2))
console.log(JSON.stringify(out, null, 2), `\nwritten to ${dest}`)
