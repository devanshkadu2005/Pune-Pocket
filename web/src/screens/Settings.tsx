import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'
import { AlertsOptIn } from './Guardian'

type Contact = { name: string; phone: string }
const MAX_CONTACTS = 3
const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

// F17/F19 emergency contacts, F16 alerts, F35 privacy: download or delete my data.
export default function Settings({ userId }: { userId: string }) {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [saved, setSaved] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('emergency_contacts').eq('id', userId).single()
      .then(({ data }) => data && setContacts((data.emergency_contacts as Contact[]) ?? []))
  }, [userId])

  async function saveContacts(e: React.FormEvent) {
    e.preventDefault()
    const clean = contacts.filter((c) => c.name.trim() && c.phone.replace(/\D/g, '').length >= 10)
    const { error } = await supabase.from('profiles').update({ emergency_contacts: clean }).eq('id', userId)
    if (error) return setErr(error.message)
    setContacts(clean)
    setSaved('Saved.')
  }

  async function download() {
    const { data, error } = await supabase.rpc('export_my_data')
    if (error) return setErr(error.message)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    a.download = 'pune-pocket-my-data.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function deleteAccount() {
    setErr('')
    const { data } = await supabase.auth.getSession()
    const r = await fetch(`${API}/account/delete`, { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}` } })
      .catch(() => null)
    if (!r?.ok) return setErr((await r?.json().catch(() => null))?.detail ?? 'Could not reach the server. Try again.')
    await supabase.auth.signOut({ scope: 'local' }) // the account is gone; there is no server session left to end
    location.hash = '#/'
  }

  const set = (i: number, patch: Partial<Contact>) => { setSaved(''); setContacts(contacts.map((c, j) => (j === i ? { ...c, ...patch } : c))) }

  return (
    <>
      <h1 className="text-xl font-bold">Settings</h1>
      <Card>
        <CardHeader><CardTitle>Emergency contacts</CardTitle>
          <CardDescription>Your warden or a parent. Used for the running-late message and for sending your location after an SOS. Only you can see them.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={saveContacts} className="grid gap-3">
            {contacts.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <div className="grid gap-1"><Label htmlFor={`cn${i}`}>Name</Label>
                  <Input id={`cn${i}`} value={c.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Warden" /></div>
                <div className="grid gap-1"><Label htmlFor={`cp${i}`}>Phone</Label>
                  <Input id={`cp${i}`} type="tel" inputMode="tel" value={c.phone} onChange={(e) => set(i, { phone: e.target.value })} placeholder="98xxxxxxxx" /></div>
                <Button type="button" variant="ghost" aria-label={`Remove ${c.name || 'contact'}`} onClick={() => setContacts(contacts.filter((_, j) => j !== i))}>✕</Button>
              </div>
            ))}
            {contacts.length < MAX_CONTACTS && (
              <Button type="button" variant="outline" onClick={() => setContacts([...contacts, { name: '', phone: '' }])}>Add a contact</Button>
            )}
            <Button type="submit">Save contacts</Button>
            {saved && <p role="status" className="text-sm text-muted-foreground">{saved}</p>}
          </form>
        </CardContent>
      </Card>

      <PaymentDetails userId={userId} />

      <Card>
        <CardHeader><CardTitle>Leave-time alerts</CardTitle></CardHeader>
        <CardContent><AlertsOptIn /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Your data</CardTitle>
          <CardDescription>Location sharing is off unless you turn it on inside an outing, and positions are deleted when you're back.</CardDescription></CardHeader>
        <CardContent className="grid gap-3">
          <Button variant="outline" onClick={download}>Download my data</Button>
          <div className="grid gap-1.5">
            <Label htmlFor="del">Delete my account and data: type DELETE to confirm</Label>
            <Input id="del" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            <Button variant="destructive" disabled={confirmText !== 'DELETE'} onClick={deleteAccount}>Delete my account</Button>
            <p className="text-xs text-muted-foreground">Outings you organise pass to another member. This cannot be undone.</p>
          </div>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        </CardContent>
      </Card>
    </>
  )
}

// F24 UPI id so friends can pay you in one tap; F26 monthly budget for the spending meter.
function PaymentDetails({ userId }: { userId: string }) {
  const [upi, setUpi] = useState('')
  const [budget, setBudget] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('profiles').select('upi_id, monthly_budget').eq('id', userId).single()
      .then(({ data }) => { setUpi(data?.upi_id ?? ''); setBudget(data?.monthly_budget ? String(data.monthly_budget) : '') })
  }, [userId])
  async function save(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('profiles')
      .update({ upi_id: upi.trim() || null, monthly_budget: budget ? Number(budget) : null }).eq('id', userId)
    setMsg(error ? (error.message.includes('upi_id') ? 'That UPI id looks wrong. It looks like name@bank.' : error.message) : 'Saved.')
  }
  return (
    <Card>
      <CardHeader><CardTitle>Money</CardTitle>
        <CardDescription>Your UPI id is shown only to people in your friend groups, so they can pay you back.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={save} className="grid gap-3">
          <div className="grid gap-1"><Label htmlFor="upi">UPI id</Label>
            <Input id="upi" value={upi} onChange={(e) => { setUpi(e.target.value); setMsg('') }} placeholder="name@okaxis" autoComplete="off" /></div>
          <div className="grid gap-1"><Label htmlFor="budget">Monthly outing budget (₹)</Label>
            <Input id="budget" inputMode="numeric" value={budget} onChange={(e) => { setBudget(e.target.value.replace(/\D/g, '').slice(0, 7)); setMsg('') }} placeholder="3000" /></div>
          <Button type="submit">Save</Button>
          {msg && <p role="status" className="text-sm text-muted-foreground">{msg}</p>}
        </form>
      </CardContent>
    </Card>
  )
}
