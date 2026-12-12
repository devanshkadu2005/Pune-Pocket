import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { allocate, billTotal, inr, itemWeights, parseBill, parseUpi, settle, toCsv, upiLink } from '@/lib/money'
import { enqueue, isNetworkError } from '@/lib/outbox'
import { showDate } from '@/lib/route'
import { supabase } from '@/lib/supabase'
import { selectClass } from './Home'

type Person = { user_id: string; name: string }
type Mode = 'equal' | 'shares' | 'percent' | 'exact' | 'items'
type Item = { name: string; price: number; users: string[] }
const CATEGORIES = ['food', 'travel', 'tickets', 'shopping', 'other'] as const
const MODES: [Mode, string][] = [['equal', 'Equally'], ['shares', 'By shares'], ['percent', 'By %'], ['exact', 'Exact amounts'], ['items', 'By bill items']]
const num = (s: string | undefined) => (s && Number.isFinite(Number(s)) ? Number(s) : 0)
const r2 = (x: number) => Math.round(x * 100) / 100
/** YYYY-MM-DD in the phone's own time zone (a 2 am expense belongs to that day, not to yesterday in UTC). */
const localDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA')

/** Runs OCR on the phone (F21/F22): the photo never leaves the device. */
async function readPhoto(file: File): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const w = await createWorker('eng')
  try { return (await w.recognize(file)).data.text } finally { await w.terminate() }
}

// F21-F23: add an expense to the outing's friend group, split any way, optionally from a scanned bill or UPI screenshot.
export function AddExpense({ groupId, roomId, members, userId, onAdded }: {
  groupId: string; roomId: string | null; members: Person[]; userId: string; onAdded?: () => void
}) {
  const [amount, setAmount] = useState('')
  const [desc, setDesc] = useState('')
  const [category, setCategory] = useState<string>('food')
  const [mode, setMode] = useState<Mode>('equal')
  const [picked, setInSplit] = useState<string[] | null>(null)
  const inSplit = useMemo(() => picked ?? members.map((m) => m.user_id), [picked, members])
  const [weights, setWeights] = useState<Record<string, string>>({})
  const [several, setSeveral] = useState(false)
  const [paid, setPaid] = useState<Record<string, string>>({})
  const [items, setItems] = useState<Item[]>([])
  const [ocr, setOcr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const clear = () => setOcr((m) => (m.startsWith('No internet') ? '' : m))   // the app shows "Synced" once the outbox is sent
    addEventListener('online', clear)
    return () => removeEventListener('online', clear)
  }, [])

  const amt = r2(num(amount))
  const name = (u: string) => members.find((m) => m.user_id === u)?.name ?? '?'

  const { shares, problem } = useMemo(() => {
    if (amt <= 0) return { shares: {}, problem: 'Enter the amount' }
    if (amt > 100000) return { shares: {}, problem: 'That is more than ₹1,00,000: check the amount' }
    const w = Object.fromEntries(inSplit.map((u) => [u, num(weights[u])]))
    if (mode === 'equal') return inSplit.length ? { shares: allocate(amt, Object.fromEntries(inSplit.map((u) => [u, 1]))), problem: '' } : { shares: {}, problem: 'Pick who shares it' }
    if (mode === 'shares') return { shares: allocate(amt, w), problem: Object.values(w).some((x) => x > 0) ? '' : 'Give at least one person a share' }
    if (mode === 'percent') {
      const t = r2(Object.values(w).reduce((a, b) => a + b, 0))
      return t === 100 ? { shares: allocate(amt, w), problem: '' } : { shares: {}, problem: `Percentages add up to ${t}%, not 100%` }
    }
    if (mode === 'exact') {
      const t = r2(Object.values(w).reduce((a, b) => a + b, 0))
      return t === amt ? { shares: Object.fromEntries(Object.entries(w).filter(([, x]) => x > 0)), problem: '' }
        : { shares: {}, problem: `Amounts add up to ${inr(t)}, not ${inr(amt)}` }
    }
    if (!items.length) return { shares: {}, problem: 'Scan a bill or add items' }
    if (items.some((i) => !i.users.length)) return { shares: {}, problem: 'Tap who had each item' }
    return { shares: allocate(amt, itemWeights(items)), problem: '' }
  }, [amt, mode, inSplit, weights, items])

  const payments = useMemo<Record<string, number>>(() => (several
    ? Object.fromEntries(Object.entries(paid).map(([u, v]) => [u, r2(num(v))]).filter(([, v]) => (v as number) > 0))
    : { [userId]: amt }), [several, paid, userId, amt])
  const paidTotal = r2(Object.values(payments).reduce((a, b) => a + b, 0))
  const payProblem = several && paidTotal !== amt ? `Payments add up to ${inr(paidTotal)}, not ${inr(amt)}` : ''

  async function scan(file: File | undefined, kind: 'bill' | 'upi') {
    if (!file) return
    setErr(''); setOcr('Reading the photo on your phone…')
    try {
      const text = await readPhoto(file)
      if (kind === 'upi') {
        const u = parseUpi(text)
        if (u.amount) setAmount(String(u.amount))
        if (u.payee) setDesc(u.payee)
        setOcr(u.amount ? `Read ${inr(u.amount)}${u.payee ? ` to ${u.payee}` : ''}. Check it before saving.` : 'Could not find an amount. Type it in.')
      } else {
        const b = parseBill(text)
        const shop = text.split('\n').map((l) => l.trim()).find((l) => l.length > 2 && !/\d/.test(l))
        if (shop && !desc) setDesc(shop.slice(0, 120))
        setCategory('food')
        setItems(b.items.map(([n, p]) => ({ name: n, price: p, users: [] })))
        setAmount(String(billTotal(b.items, b.extras)))
        setMode('items')
        setOcr(b.items.length ? `Found ${b.items.length} items. Check prices, then tap who had what.` : 'No items found. Add them by hand.')
      }
    } catch {
      setOcr('Could not read the photo. Type the amount instead.')
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (problem || payProblem) return
    setBusy(true); setErr('')
    const people: Record<string, { paid: number; share: number }> = {}
    for (const [u, s] of Object.entries(shares)) people[u] = { paid: 0, share: s }
    for (const [u, p] of Object.entries(payments)) people[u] = { share: people[u]?.share ?? 0, paid: p }
    const args = {
      // p_room null = not tied to one outing (the SQL accepts it; generated types do not know)
      p_group: groupId, p_room: roomId as string, p_amount: amt, p_description: desc.slice(0, 120), p_category: category,
      p_people: people, p_items: mode === 'items' ? items : [],
      p_client_id: crypto.randomUUID(),   // a retry of this same save (lost reply, outbox) is stored once
    }
    const { error } = navigator.onLine ? await supabase.rpc('add_expense', args) : { error: { message: 'offline' } }
    setBusy(false)
    if (error && isNetworkError(error)) {
      enqueue('add_expense', args)
      setOcr(`No internet: saved on this phone, it will be added when you're back online.`)
    } else if (error) return setErr(error.message)
    setAmount(''); setDesc(''); setItems([]); setWeights({}); setPaid({}); setSeveral(false); setMode('equal'); setInSplit(null); setCategory('food')
    if (!error) setOcr('')
    onAdded?.()
  }

  const toggle = (list: string[], u: string) => (list.includes(u) ? list.filter((x) => x !== u) : [...list, u])

  return (
    <form onSubmit={save} className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" asChild>
          <label>Scan a bill<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => scan(e.target.files?.[0], 'bill')} /></label>
        </Button>
        <Button type="button" variant="outline" size="sm" asChild>
          <label>Scan a UPI screenshot<input type="file" accept="image/*" className="sr-only" onChange={(e) => scan(e.target.files?.[0], 'upi')} /></label>
        </Button>
      </div>
      {ocr && <p role="status" className="text-sm text-muted-foreground">{ocr}</p>}
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1"><Label htmlFor="ex-amt">Amount (₹)</Label>
          <Input id="ex-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="450" /></div>
        <div className="grid gap-1"><Label htmlFor="ex-cat">Category</Label>
          <select id="ex-cat" className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
          </select></div>
      </div>
      <div className="grid gap-1"><Label htmlFor="ex-desc">What was it?</Label>
        <Input id="ex-desc" maxLength={120} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Dinner at Vaishali" /></div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Paid by</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={several} onChange={(e) => setSeveral(e.target.checked)} /> Several people paid
        </label>
        {!several ? <p className="text-sm text-muted-foreground">You paid {amt > 0 ? inr(amt) : 'it'}.</p>
          : members.map((m) => (
            <div key={m.user_id} className="grid grid-cols-[1fr_7rem] items-center gap-2">
              <Label htmlFor={`pd-${m.user_id}`}>{m.name}{m.user_id === userId && ' (you)'}</Label>
              <Input id={`pd-${m.user_id}`} inputMode="decimal" value={paid[m.user_id] ?? ''} placeholder="0"
                onChange={(e) => setPaid({ ...paid, [m.user_id]: e.target.value.replace(/[^\d.]/g, '') })} />
            </div>
          ))}
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Split</legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Split mode">
          {MODES.map(([m, label]) => (
            <Button key={m} type="button" size="sm" variant={mode === m ? 'default' : 'outline'} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>{label}</Button>
          ))}
        </div>
        {mode !== 'items' && members.map((m) => (
          <div key={m.user_id} className="grid grid-cols-[1fr_7rem] items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={inSplit.includes(m.user_id)} onChange={() => setInSplit(toggle(inSplit, m.user_id))} />
              {m.name}{m.user_id === userId && ' (you)'}
            </label>
            {mode === 'equal' || !inSplit.includes(m.user_id)
              ? <span className="text-right text-sm tabular-nums">{shares[m.user_id] ? inr(shares[m.user_id]) : '—'}</span>
              : <Input aria-label={`${m.name}: ${mode === 'shares' ? 'shares' : mode === 'percent' ? 'percent' : 'rupees'}`} inputMode="decimal"
                  value={weights[m.user_id] ?? ''} placeholder={mode === 'shares' ? '1' : mode === 'percent' ? '%' : '₹'}
                  onChange={(e) => setWeights({ ...weights, [m.user_id]: e.target.value.replace(/[^\d.]/g, '') })} />}
          </div>
        ))}
        {mode === 'items' && (
          <div className="grid gap-2">
            {items.map((it, i) => (
              <div key={i} className="grid gap-1 rounded-md border p-2">
                <div className="grid grid-cols-[1fr_6rem_auto] gap-2">
                  <Input aria-label="Item" value={it.name} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <Input aria-label={`${it.name} price`} inputMode="decimal" value={it.price}
                    onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, price: num(e.target.value.replace(/[^\d.]/g, '')) } : x)))} />
                  <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${it.name}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</Button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {members.map((m) => (
                    <Button key={m.user_id} type="button" size="sm" variant={it.users.includes(m.user_id) ? 'default' : 'outline'} aria-pressed={it.users.includes(m.user_id)}
                      onClick={() => setItems(items.map((x, j) => (j === i ? { ...x, users: toggle(x.users, m.user_id) } : x)))}>{m.name}</Button>
                  ))}
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, { name: 'Item', price: 0, users: [] }])}>Add an item</Button>
            {Object.keys(shares).length > 0 && (
              <p className="text-sm text-muted-foreground">Tax and service split by what each person ordered: {Object.entries(shares).map(([u, s]) => `${name(u)} ${inr(s)}`).join(', ')}</p>
            )}
          </div>
        )}
      </fieldset>
      {(problem || payProblem) && amt > 0 && <p className="text-sm text-warn-ink dark:text-warn">{problem || payProblem}</p>}
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <Button type="submit" disabled={busy || !!problem || !!payProblem}>{busy ? 'Saving…' : 'Add expense'}</Button>
    </form>
  )
}

type Balance = { user_id: string | null; name: string; upi_id: string | null; net: number }
type Settlement = { id: string; from_user: string | null; to_user: string | null; amount: number; paid: boolean; created_at: string }
type Expense = { id: string; amount: number; description: string | null; category: string | null; created_at: string; created_by: string | null; payer: string | null }

// F24/F25: one friend group's running tab: balances, who pays whom, UPI links, confirmations, history.
function GroupTab({ groupId, userId }: { groupId: string; userId: string }) {
  const [bal, setBal] = useState<Balance[]>([])
  const [sets, setSets] = useState<Settlement[]>([])
  const [exps, setExps] = useState<Expense[]>([])
  const [err, setErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const load = useCallback(async () => {
    const [b, s, e] = await Promise.all([
      supabase.rpc('group_balances', { gid: groupId }, { get: true }),
      supabase.from('settlements').select('id, from_user, to_user, amount, paid, created_at').eq('group_id', groupId).order('created_at', { ascending: false }).limit(50),
      supabase.from('expenses').select('id, amount, description, category, created_at, created_by, payer').eq('group_id', groupId).order('created_at', { ascending: false }).limit(50),
    ])
    setBal((b.data ?? []).map((x) => ({ ...x, net: Number(x.net) })))
    setSets(s.data ?? [])
    setExps(e.data ?? [])
    setLoaded(true)
  }, [groupId])
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- load() awaits the network before any setState
    load()
    const ch = supabase.channel(`money:${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `group_id=eq.${groupId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements', filter: `group_id=eq.${groupId}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [groupId, load])

  const who = (u: string | null) => bal.find((b) => b.user_id === u)?.name ?? 'Deleted user'
  const plan = settle(Object.fromEntries(bal.filter((b) => b.user_id).map((b) => [b.user_id!, b.net])))
  const pendingFromMe = (to: string) => sets.some((s) => !s.paid && s.from_user === userId && s.to_user === to)
  const pendingToMe = (from: string) => sets.some((s) => !s.paid && s.to_user === userId && s.from_user === from)
  const [busy, setBusy] = useState(false)
  const act = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true)
    const { error } = await p
    setErr(error?.message ?? '')
    await load()
    setBusy(false)
  }

  // members always get a row for themselves, so no rows at all means this isn't one of my groups (or a bad link)
  if (loaded && !bal.length) return <p className="text-sm text-muted-foreground">This group isn’t one of yours. Open Money to see your groups.</p>

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader><CardTitle>Balances</CardTitle><CardDescription>Across every outing with this group.</CardDescription></CardHeader>
        <CardContent className="grid gap-1.5">
          {bal.map((b) => (
            <div key={b.user_id ?? 'deleted'} className="flex justify-between text-sm">
              <span>{b.name}{b.user_id === userId && ' (you)'}</span>
              <span className={`mono font-medium ${b.net > 0.004 ? 'text-ok-ink' : b.net < -0.004 ? 'text-foreground' : 'text-muted-foreground'}`}>
                {b.net > 0.004 ? `gets back ${inr(b.net)}` : b.net < -0.004 ? `owes ${inr(-b.net)}` : 'settled'}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Settle up</CardTitle><CardDescription>{plan.length ? `${plan.length} payment${plan.length > 1 ? 's' : ''} clears everything.` : 'Everyone is square.'}</CardDescription></CardHeader>
        <CardContent className="grid gap-3">
          {plan.map((t, i) => {
            const to = bal.find((b) => b.user_id === t.to)
            return (
              <div key={i} className="slip grid gap-2 font-sans">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm"><b>{who(t.from)}</b> pays <b>{who(t.to)}</b></p>
                  <p className="mono text-2xl font-medium">{inr(t.amount)}</p>
                </div>
                {t.from === userId && (pendingFromMe(t.to)
                  ? <p className="text-sm text-muted-foreground">Waiting for {who(t.to)} to confirm.</p>
                  : <div className="slip-stub mt-0 flex flex-wrap gap-2">
                      {to?.upi_id
                        ? <Button size="sm" asChild><a href={upiLink(to.upi_id, to.name, t.amount, 'Pune Pocket')}>Pay {inr(t.amount)} with UPI</a></Button>
                        : <span className="text-xs text-muted-foreground">{who(t.to)} hasn't added a UPI id.</span>}
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => act(supabase.from('settlements').insert({ group_id: groupId, from_user: userId, to_user: t.to, amount: t.amount }))}>I’ve paid</Button>
                    </div>)}
                {t.to === userId && !pendingToMe(t.from) && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => act(supabase.from('settlements').insert({ group_id: groupId, from_user: t.from, to_user: userId, amount: t.amount, paid: true }))}>
                    I got {inr(t.amount)} from {who(t.from)}</Button>
                )}
              </div>
            )
          })}
          {sets.filter((s) => !s.paid && s.to_user === userId).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-md bg-muted p-3 text-sm">
              <span>{who(s.from_user)} says they paid you {inr(s.amount)}</span>
              <Button size="sm" disabled={busy} onClick={() => act(supabase.from('settlements').update({ paid: true }).eq('id', s.id))}>Confirm</Button>
            </div>
          ))}
          {sets.filter((s) => !s.paid && s.from_user === userId).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>You paid {who(s.to_user)} {inr(s.amount)}: not confirmed yet</span>
              <Button size="sm" variant="ghost" onClick={() => act(supabase.from('settlements').delete().eq('id', s.id))}>Undo</Button>
            </div>
          ))}
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>History</CardTitle></CardHeader>
        <CardContent className="grid gap-2">
          {!exps.length && !sets.some((s) => s.paid) && <p className="text-sm text-muted-foreground">No expenses yet. Add one from an outing.</p>}
          {exps.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="grid min-w-0"><span className="truncate">{e.description || e.category}</span><span className="text-xs text-muted-foreground">{who(e.payer)} paid, <span className="mono">{showDate(e.created_at)}</span></span></span>
              <span className="flex items-center gap-1 tabular-nums">{inr(Number(e.amount))}
                {(e.created_by === userId || e.payer === userId) && (
                  <Button size="sm" variant="ghost" aria-label={`Delete ${e.description || 'expense'}`}
                    onClick={() => confirm('Delete this expense for everyone?') && act(supabase.from('expenses').delete().eq('id', e.id))}>✕</Button>)}
              </span>
            </div>
          ))}
          {sets.filter((s) => s.paid).map((s) => (
            <p key={s.id} className="text-sm text-muted-foreground">{who(s.from_user)} paid {who(s.to_user)} {inr(Number(s.amount))}, <span className="mono">{showDate(s.created_at)}</span></p>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

type Spend = { share: number; paid: number; expenses: { created_at: string; category: string | null; description: string | null; amount: number } }

// F26: what I spent (my share, not what I happened to pay), by month and category, against my monthly budget.
function Insights({ userId }: { userId: string }) {
  const [now] = useState(() => localDay(new Date().toISOString()).slice(0, 7))
  const [rows, setRows] = useState<Spend[]>([])
  const [budget, setBudget] = useState<number | null>(null)
  useEffect(() => {
    supabase.from('expense_shares').select('share, paid, expenses!inner(created_at, category, description, amount)').eq('user_id', userId)
      .then(({ data }) => setRows((data ?? []) as unknown as Spend[]))
    supabase.from('profiles').select('monthly_budget').eq('id', userId).single().then(({ data }) => setBudget(data?.monthly_budget ?? null))
  }, [userId])
  const month = (iso: string) => localDay(iso).slice(0, 7)
  const byMonth = new Map<string, number>()
  const byCat = new Map<string, number>()
  for (const r of rows) {
    byMonth.set(month(r.expenses.created_at), (byMonth.get(month(r.expenses.created_at)) ?? 0) + Number(r.share))
    if (month(r.expenses.created_at) === now) byCat.set(r.expenses.category ?? 'other', (byCat.get(r.expenses.category ?? 'other') ?? 0) + Number(r.share))
  }
  const thisMonth = r2(byMonth.get(now) ?? 0)
  const months = [...byMonth.entries()].sort().slice(-6)
  const top = Math.max(1, ...months.map(([, v]) => v), ...byCat.values())
  const csv = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([toCsv([['date', 'description', 'category', 'bill', 'you paid', 'your share'],
      ...rows.map((r) => [localDay(r.expenses.created_at), r.expenses.description ?? '', r.expenses.category ?? '', r.expenses.amount, r.paid, r.share])])], { type: 'text/csv' }))
    a.download = 'pune-pocket-spending.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const bar = (label: string, v: number) => (
    <div key={label} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-sm">
      <span className="truncate">{label}</span>
      <span className="h-2.5 rounded-full bg-primary/80" style={{ width: `${Math.max(2, (v / top) * 100)}%` }} />
      <span className="text-right tabular-nums">{inr(r2(v))}</span>
    </div>
  )
  return (
    <Card className="print:shadow-none">
      <CardHeader><CardTitle>Your spending</CardTitle>
        <CardDescription>Your share of each bill, whoever paid at the table.</CardDescription></CardHeader>
      <CardContent className="grid gap-4">
        <div>
          <p className="text-2xl font-semibold tabular-nums">{inr(thisMonth)} <span className="text-sm font-normal text-muted-foreground">this month</span></p>
          {budget ? (
            <>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={thisMonth} aria-label="Spent of monthly budget">
                <div className={`h-full ${thisMonth > budget ? 'bg-danger' : thisMonth > budget * 0.8 ? 'bg-warn' : 'bg-ok'}`} style={{ width: `${Math.min(100, (thisMonth / budget) * 100)}%` }} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{thisMonth > budget ? `${inr(r2(thisMonth - budget))} over` : `${inr(r2(budget - thisMonth))} left`} of your {inr(budget)} budget</p>
            </>
          ) : <p className="text-sm text-muted-foreground">Set a monthly budget in <a className="underline" href="#/settings">Settings</a> to track it.</p>}
        </div>
        {byCat.size > 0 && <div className="grid gap-1.5"><p className="text-sm font-medium">This month by category</p>{[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => bar(c, v))}</div>}
        {months.length > 1 && <div className="grid gap-1.5"><p className="text-sm font-medium">By month</p>{months.map(([m, v]) => bar(new Date(`${m}-01`).toLocaleString('en-IN', { month: 'short', year: '2-digit' }), v))}</div>}
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={csv} disabled={!rows.length}>Export CSV</Button>
          <Button variant="outline" size="sm" onClick={() => print()} disabled={!rows.length}>Save as PDF</Button>
        </div>
      </CardContent>
    </Card>
  )
}

type Group = { id: string; name: string; members: number; last_outing: string | null }

export default function MoneyScreen({ userId, groupId }: { userId: string; groupId?: string }) {
  const [groups, setGroups] = useState<Group[] | null>(null)
  useEffect(() => { supabase.rpc('my_groups', undefined, { get: true }).then(({ data }) => setGroups((data ?? []).map((g) => ({ ...g, members: Number(g.members) })))) }, [])
  const gid = groupId ?? groups?.[0]?.id
  return (
    <>
      <h1 className="text-xl font-bold">Money</h1>
      {groups && !groups.length && <p className="text-sm text-muted-foreground">No friend groups yet. Each outing starts one, and its balances carry over to the next outing with the same friends.</p>}
      {groups && groups.length > 1 && (
        <div className="grid gap-1"><Label htmlFor="grp">Friend group</Label>
          <select id="grp" className={selectClass} value={gid} onChange={(e) => { location.hash = `#/money/${e.target.value}` }}>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.members} people)</option>)}
          </select></div>
      )}
      {gid && <GroupTab key={gid} groupId={gid} userId={userId} />}
      <Insights userId={userId} />
      {groups && groups.length > 0 && <p className="text-xs text-muted-foreground print:hidden">Planning another outing with the same friends? Pick this group when you create it: <Badge variant="outline">balances carry over</Badge></p>}
    </>
  )
}
