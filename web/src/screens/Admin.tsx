import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { showDate } from '@/lib/route'
import { supabase, type Tables } from '@/lib/supabase'

type Quality = Record<string, number> & { models: { name: string; n: number; trained_at: string }[] }
const LABELS: Record<string, string> = {
  unverified_places: 'Places not verified', places_without_hours: 'Places with no opening hours', places_without_location: 'Places with no map pin',
  reviews_waiting: 'Reviews waiting', fare_quotes: 'Fare quotes collected', trips_logged: 'Trips logged', trips_suspicious: 'Suspicious trips (dropped when retraining)',
}
const WARN = new Set(['unverified_places', 'places_without_hours', 'places_without_location', 'reviews_waiting', 'trips_suspicious'])

// F34 admin: the team verifies places and hours, moderates reviews, posts events (F14) and watches data quality.
// Every write here is also checked by the database (is_admin()), so hiding this page is not the protection.
export default function Admin() {
  const [q, setQ] = useState<Quality | null>(null)
  const [denied, setDenied] = useState(false)
  const [reviews, setReviews] = useState<(Tables<'reviews'> & { places: { name: string } | null })[]>([])
  const [places, setPlaces] = useState<(Tables<'places'> & { place_hours: Tables<'place_hours'>[] })[]>([])
  const [events, setEvents] = useState<Tables<'events'>[]>([])
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => {
    const d = await supabase.rpc('data_quality')
    if (d.error) return setDenied(true)
    setQ(d.data as Quality)
    const [r, p, e] = await Promise.all([
      supabase.from('reviews').select('*, places(name)').eq('approved', false).order('created_at').limit(50),
      supabase.from('places').select('*, place_hours(*)').order('verified').order('name'),
      supabase.from('events').select('*').order('starts_at', { ascending: false }).limit(30),
    ])
    setReviews(r.data ?? []); setPlaces(p.data ?? []); setEvents(e.data ?? [])
  }, [])
  // eslint-disable-next-line react/set-state-in-effect -- load() awaits the network before any setState
  useEffect(() => { load() }, [load])
  const act = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p
    setMsg(error ? error.message : ok)
    load()
  }

  if (denied) return <p className="text-sm text-muted-foreground">This page is for the Pune Pocket team.</p>
  if (!q) return <p className="text-sm text-muted-foreground">Loading…</p>
  return (
    <>
      <h1 className="text-xl font-bold">Admin</h1>
      {msg && <p role="status" className="text-sm text-muted-foreground">{msg}</p>}
      <Card>
        <CardHeader><CardTitle>Data quality</CardTitle></CardHeader>
        <CardContent className="grid gap-1.5 text-sm">
          {Object.entries(LABELS).map(([k, l]) => (
            <div key={k} className="flex justify-between"><span>{l}</span>
              <Badge variant={WARN.has(k) && q[k] > 0 ? 'destructive' : 'outline'}>{q[k]}</Badge></div>
          ))}
          <p className="mt-2 text-muted-foreground">{q.models.length ? q.models.map((m) => `${m.name}: ${m.n} trips, ${showDate(m.trained_at)}`).join('; ')
            : 'Models not retrained yet: the weekly job runs once trips are logged.'}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Reviews waiting ({reviews.length})</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          {!reviews.length && <p className="text-sm text-muted-foreground">Nothing to moderate.</p>}
          {reviews.map((r) => (
            <div key={r.id} className="grid gap-1.5 rounded-md border p-3 text-sm">
              <p><b>{r.places?.name}</b> <span aria-label={`${r.rating} of 5`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span></p>
              {r.tip && <p className="text-muted-foreground">“{r.tip}”</p>}
              <div className="flex gap-2">
                <Button size="sm" onClick={() => act(supabase.from('reviews').update({ approved: true }).eq('id', r.id), 'Approved.')}>Approve</Button>
                <Button size="sm" variant="outline" onClick={() => act(supabase.from('reviews').delete().eq('id', r.id), 'Removed.')}>Remove</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Places</CardTitle><CardDescription>Verify a place once someone has checked its details and hours in person.</CardDescription></CardHeader>
        <CardContent className="grid gap-2">
          {places.map((p) => <PlaceRow key={p.id} p={p} onSave={act} />)}
        </CardContent>
      </Card>

      <EventForm onSave={act} />
      {events.map((e) => (
        <div key={e.id} className="flex items-center justify-between gap-2 text-sm">
          <span>{e.title} <span className="text-muted-foreground">· {showDate(e.starts_at)}</span></span>
          <Button size="sm" variant="ghost" aria-label={`Delete ${e.title}`} onClick={() => act(supabase.from('events').delete().eq('id', e.id), 'Event deleted.')}>✕</Button>
        </div>
      ))}
    </>
  )
}

type Save = (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => void

function PlaceRow({ p, onSave }: { p: Tables<'places'> & { place_hours: Tables<'place_hours'>[] }; onSave: Save }) {
  const [opens, setOpens] = useState(p.place_hours[0]?.opens.slice(0, 5) ?? '')
  const [closes, setCloses] = useState(p.place_hours[0]?.closes.slice(0, 5) ?? '')
  return (
    <details className="rounded-md border p-2 text-sm">
      <summary className="flex cursor-pointer items-center gap-2">
        <span className="mr-auto">{p.name}</span>
        {p.verified ? <Badge>Verified</Badge> : <Badge variant="outline" className="text-muted-foreground">Unverified</Badge>}
        {!p.place_hours.length && <Badge variant="destructive">No hours</Badge>}
      </summary>
      <div className="mt-2 grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1"><Label htmlFor={`o${p.id}`}>Opens (every day)</Label><Input id={`o${p.id}`} type="time" value={opens} onChange={(e) => setOpens(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor={`c${p.id}`}>Closes</Label><Input id={`c${p.id}`} type="time" value={closes} onChange={(e) => setCloses(e.target.value)} /></div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!opens || !closes}
            onClick={() => onSave(supabase.from('place_hours').upsert([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ place_id: p.id, weekday, opens, closes }))), `Hours saved for ${p.name}.`)}>
            Save hours</Button>
          <Button size="sm" variant={p.verified ? 'outline' : 'default'}
            onClick={() => onSave(supabase.from('places').update({ verified: !p.verified }).eq('id', p.id), p.verified ? 'Marked unverified.' : `${p.name} verified.`)}>
            {p.verified ? 'Mark unverified' : 'Mark verified'}</Button>
        </div>
      </div>
    </details>
  )
}

function EventForm({ onSave }: { onSave: Save }) {
  const [title, setTitle] = useState('')
  const [at, setAt] = useState('')
  const [venue, setVenue] = useState('')
  const [link, setLink] = useState('')
  return (
    <Card>
      <CardHeader><CardTitle>Post an event</CardTitle></CardHeader>
      <CardContent>
        <form className="grid gap-2" onSubmit={(e) => {
          e.preventDefault()
          if (link && !/^https:\/\//.test(link)) return onSave(Promise.resolve({ error: { message: 'Links must start with https://' } }), '')
          onSave(supabase.from('events').insert({ title: title.trim(), starts_at: new Date(at).toISOString(), venue: venue || null, link: link || null }), 'Event posted.')
          setTitle(''); setAt(''); setVenue(''); setLink('')
        }}>
          <div className="grid gap-1"><Label htmlFor="ev-t">Title</Label><Input id="ev-t" value={title} maxLength={100} required onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor="ev-a">Starts</Label><Input id="ev-a" type="datetime-local" value={at} required onChange={(e) => setAt(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor="ev-v">Venue</Label><Input id="ev-v" value={venue} maxLength={100} onChange={(e) => setVenue(e.target.value)} /></div>
          <div className="grid gap-1"><Label htmlFor="ev-l">Link (https)</Label><Input id="ev-l" type="url" value={link} onChange={(e) => setLink(e.target.value)} /></div>
          <Button type="submit">Post event</Button>
        </form>
      </CardContent>
    </Card>
  )
}
