import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { whatsappLink } from '@/lib/guardian'
import { move, roomLink, showDate } from '@/lib/route'
import { supabase, type Place, type Room, type Tables } from '@/lib/supabase'
import { CurfewMapView, useCurfewMap } from './CurfewMap'
import { selectClass } from './Home'
import { Guardian } from './Guardian'
import { AddExpense } from './Money'
import { parseTalk } from '@/lib/talk'
import { PlanEvening } from './Plan'

const MOODS = ['food', 'shopping', 'chill', 'sightseeing'] as const
const MAX_SHORTLIST = 6
type PlaceLite = Pick<Place, 'id' | 'name' | 'tags' | 'price_min' | 'price_max' | 'verified' | 'lat' | 'lng'>
type Hostel = { id: number; name: string; curfew: string; lat: number | null; lng: number | null }

const STAGE: Record<string, string> = { planning: 'Planning', voting: 'Voting', decided: 'Decided', active: 'Tonight', done: 'Done' }

export default function RoomScreen({ id, userId }: { id: string; userId: string }) {
  const [room, setRoom] = useState<Room | null | undefined>(undefined) // undefined = loading, null = not a member / not found
  const [members, setMembers] = useState<{ user_id: string; name: string }[]>([])
  const [range, setRange] = useState<number[] | null>(null)
  const [ballots, setBallots] = useState(0)
  const [totals, setTotals] = useState<{ place_id: number; points: number }[]>([])
  const [places, setPlaces] = useState<PlaceLite[]>([])
  const [hostels, setHostels] = useState<Hostel[]>([])
  const [planTick, setPlanTick] = useState(0)
  const [err, setErr] = useState('')
  const channel = useRef<RealtimeChannel | null>(null)

  const load = useCallback(async () => {
    // Fetch everything first and set it together, so the room never shows half-loaded counts ("0 of 0 voted").
    const [{ data: r }, m, b, c, t] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', id).maybeSingle(),
      supabase.rpc('room_member_names', { rid: id }),
      supabase.rpc('room_budget_range', { rid: id }),
      supabase.rpc('room_ballot_count', { rid: id }),
      supabase.rpc('room_vote_totals', { rid: id }),
    ])
    setRoom(r)
    setMembers(m.data ?? [])
    setRange(b.data)
    setBallots(c.data ?? 0)
    setTotals(t.data ?? [])
  }, [id])

  // Everyone in the room sees joins, status changes and "someone saved prefs / voted" live.
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- load() awaits the network before any setState
    load()
    supabase.from('places').select('id,name,tags,price_min,price_max,verified,lat,lng').order('name').then(({ data }) => setPlaces(data ?? []))
    supabase.from('hostels').select('id,name,curfew,lat,lng').order('name').then(({ data }) => setHostels(data ?? []))
    const ch = supabase.channel(`room:${id}`, { config: { broadcast: { self: false } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${id}` }, load)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, load)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'plans', filter: `room_id=eq.${id}` }, () => setPlanTick((t) => t + 1))
      .on('broadcast', { event: 'changed' }, load)
      .subscribe()
    channel.current = ch
    return () => { supabase.removeChannel(ch) }
  }, [id, load])

  const hostel = hostels.find((h) => h.id === room?.hostel_id)
  const origin = useMemo<[number, number] | null>(
    () => (hostel?.lat != null && hostel.lng != null ? [hostel.lat, hostel.lng] : null), [hostel])

  const changed = () => {
    channel.current?.send({ type: 'broadcast', event: 'changed', payload: {} })
    return load()
  }

  async function join() {
    const { error } = await supabase.from('room_members').insert({ room_id: id, user_id: userId })
    if (error) setErr(error.code === '23503' ? 'This outing link is not valid.' : error.message)
    else changed()
  }

  async function updateRoom(patch: Partial<Room>) {
    setErr('')
    const { error } = await supabase.from('rooms').update(patch).eq('id', id)
    if (error) setErr(error.message)
    else changed()
  }

  if (room === undefined) return <p className="text-muted-foreground">Loading…</p>
  if (room === null)
    return (
      <Card>
        <CardHeader><CardTitle>You’re invited to an outing</CardTitle>
          <CardDescription>Join to see who’s coming and plan together.</CardDescription></CardHeader>
        <CardContent className="grid gap-2">
          <Button onClick={join}>Join outing</Button>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        </CardContent>
      </Card>
    )

  const isOrganiser = room.organiser === userId
  const name = (pid: number) => places.find((p) => p.id === pid)?.name ?? `Place ${pid}`

  return (
    <>
      <header className={`plastic tint-${room.status === 'decided' ? 'voting' : room.status} grid gap-2 p-4`}>
        <div className="flex items-start gap-2">
          <h1 className="mr-auto min-w-0 text-2xl [overflow-wrap:anywhere]">{room.title}</h1>
          <span className="shrink-0 rounded-full bg-card/80 px-2.5 py-0.5 text-xs font-medium">{STAGE[room.status] ?? room.status}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="mono">{new Date(room.outing_date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <span>Curfew <span className="mono">{room.curfew.slice(0, 5)}</span></span>
          {isOrganiser && room.status === 'planning' && (
            <label className="flex items-center gap-1.5">Late pass?
              <input aria-label="Curfew" type="time" className="mono h-8 rounded-[var(--radius-input)] border bg-card px-1.5" defaultValue={room.curfew.slice(0, 5)}
                onBlur={(e) => e.target.value && e.target.value !== room.curfew.slice(0, 5) && updateRoom({ curfew: e.target.value })} /></label>
          )}
        </div>
      </header>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      {(room.status === 'active' || room.status === 'done') && (
        <Guardian room={room} userId={userId} names={Object.fromEntries(members.map((m) => [m.user_id, m.name]))} places={places}
          hostel={origin} isOrganiser={isOrganiser} onEnd={() => confirm('End the outing? Shared locations are deleted.') && updateRoom({ status: 'done' })} />
      )}
      {(room.status === 'active' || room.status === 'done') && room.group_id && (
        <Card>
          <CardHeader><CardTitle>Add an expense</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <AddExpense groupId={room.group_id} roomId={id} members={members} userId={userId} />
            <Button variant="outline" asChild><a href={`#/money/${room.group_id}`}>See balances and settle up</a></Button>
          </CardContent>
        </Card>
      )}

      <Share id={id} title={room.title} />

      <Card>
        <CardHeader><CardTitle>Who's coming ({members.length})</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {members.map((m) => (
            <Badge key={m.user_id} variant={m.user_id === userId ? 'default' : 'outline'}>
              {m.name || 'Friend'}{m.user_id === room.organiser && ' (organiser)'}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Group budget</CardTitle></CardHeader>
        <CardContent>
          {range ? <p className="text-lg font-semibold">Plan for ₹{range[0]} to ₹{range[1]} each</p>
            : <p className="text-sm text-muted-foreground">Shown once at least 3 people have entered a budget, so nobody’s budget can be worked out.</p>}
        </CardContent>
      </Card>

      {(room.status === 'planning' || room.status === 'voting') && <MyPrefs roomId={id} onSaved={changed} />}

      {room.status === 'planning' && isOrganiser && !room.hostel_id && (
        <Card>
          <CardHeader><CardTitle>Where are you starting from?</CardTitle>
            <CardDescription>The curfew map and planner measure everything from your hostel gate.</CardDescription></CardHeader>
          <CardContent>
            <select aria-label="Starting hostel" className={selectClass} defaultValue=""
              onChange={(e) => { const h = hostels.find((x) => x.id === Number(e.target.value)); if (h) updateRoom({ hostel_id: h.id, curfew: h.curfew }) }}>
              <option value="" disabled>Pick a hostel</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </CardContent>
        </Card>
      )}
      {room.status === 'planning' && isOrganiser && <PickShortlist places={places} onStart={updateRoom} origin={origin} room={room} />}
      {room.status === 'planning' && !isOrganiser && <p className="text-sm text-muted-foreground">Waiting for the organiser to shortlist places for a vote.</p>}

      {room.status === 'voting' && (
        <Vote room={room} name={name} members={members.length} ballots={ballots} totals={totals}
          isOrganiser={isOrganiser} onVoted={changed} onError={setErr} />
      )}

      {room.status === 'decided' && room.winner_place && (
        <Card>
          <CardHeader><CardTitle>The group picked {name(room.winner_place)}</CardTitle></CardHeader>
          <CardContent><Totals totals={totals} name={name} final /></CardContent>
        </Card>
      )}
      {room.status === 'decided' && room.winner_place && (origin
        ? <PlanEvening room={room} origin={origin} places={places} members={members.length} isOrganiser={isOrganiser}
            savedTick={planTick} onSaved={changed} onStart={() => updateRoom({ status: 'active' })} />
        : <p className="text-sm text-muted-foreground">The organiser’s hostel isn’t set, so the evening can’t be planned yet.</p>)}
    </>
  )
}

function Share({ id, title }: { id: string; title: string }) {
  const [qr, setQr] = useState('')
  const link = roomLink(id)
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 200 }).then(setQr) }, [link])
  return (
    <Card>
      <CardHeader><CardTitle>Invite friends</CardTitle></CardHeader>
      <CardContent className="grid gap-2">
        <Button asChild><a href={whatsappLink(`Join "${title}" on Pune Pocket: ${link}`)} target="_blank" rel="noreferrer">Share on WhatsApp</a></Button>
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(link)}>Copy link</Button>
        <details>
          <summary className="cursor-pointer text-sm">Show QR code</summary>
          {qr && <img src={qr} alt="QR code for the outing link" className="mx-auto mt-2" width={200} height={200} />}
        </details>
      </CardContent>
    </Card>
  )
}

// F2 + F3: private to this user (row-level security); only the range is shared.
function MyPrefs({ roomId, onSaved }: { roomId: string; onSaved: () => void }) {
  const [p, setP] = useState<Partial<Tables<'private_prefs'>>>({ food: 'any', mood: 'food' })
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState('')
  const [talk, setTalk] = useState('')
  const [heard, setHeard] = useState('')
  useEffect(() => {
    supabase.from('private_prefs').select('*').eq('room_id', roomId).maybeSingle()
      .then(({ data }) => { if (data) { setP(data); setSaved(true) } })
  }, [roomId])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const { error } = await supabase.from('private_prefs').upsert({
      room_id: roomId, budget: Number(p.budget), food: p.food!, mood: p.mood!,
      walk_limit_m: p.walk_limit_m ? Number(p.walk_limit_m) : null,
    })
    if (error) return setErr(error.message)
    setSaved(true)
    onSaved()
  }

  return (
    <Card>
      <CardHeader><CardTitle>Your preferences</CardTitle>
        <CardDescription>Only you can see these. Friends see just the group’s budget range.</CardDescription></CardHeader>
      <CardContent>
        <div className="mb-3 grid gap-1.5">
          <Label htmlFor="talk">Or just describe it</Label>
          <div className="flex gap-2">
            <Input id="talk" value={talk} maxLength={200} onChange={(e) => setTalk(e.target.value)} placeholder="cheap chill evening, veg, back by 9:30" />
            <Button type="button" variant="outline" disabled={!talk.trim()} onClick={() => {
              const r = parseTalk(talk)
              setP({ ...p, ...(r.budget && { budget: r.budget }), ...(r.food && { food: r.food }), ...(r.mood && { mood: r.mood }) })
              const bits = [r.budget && `₹${r.budget}`, r.food, r.mood, r.people && `${r.people} people`, r.backBy && `back by ${r.backBy}`].filter(Boolean)
              setHeard(bits.length ? `Filled in: ${bits.join(', ')}. Check it, then save.${r.backBy ? ' The curfew is set by the hostel; the organiser plans around it.' : ''}` : "Couldn't pick anything out. Fill the form instead.")
            }}>Fill</Button>
          </div>
          {heard && <p role="status" className="text-xs text-muted-foreground">{heard}</p>}
        </div>
        <form onSubmit={save} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="budget">Max budget (₹ per person)</Label>
            <Input id="budget" type="number" inputMode="numeric" min={50} max={20000} step={10} required
              value={p.budget ?? ''} onChange={(e) => setP({ ...p, budget: Number(e.target.value) })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="food">Food</Label>
              <select id="food" className={selectClass} value={p.food} onChange={(e) => setP({ ...p, food: e.target.value })}>
                <option value="any">Anything</option><option value="veg">Veg</option><option value="jain">Jain</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="mood">Mood</Label>
              <select id="mood" className={selectClass} value={p.mood} onChange={(e) => setP({ ...p, mood: e.target.value })}>
                {MOODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="walk">Max walking (metres, optional)</Label>
            <Input id="walk" type="number" inputMode="numeric" min={0} max={5000} step={50}
              value={p.walk_limit_m ?? ''} onChange={(e) => setP({ ...p, walk_limit_m: e.target.value ? Number(e.target.value) : null })} />
          </div>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <Button type="submit" variant={saved ? 'outline' : 'default'}>{saved ? 'Update preferences' : 'Save preferences'}</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function PickShortlist({ places, onStart, origin, room }: {
  places: PlaceLite[]; onStart: (patch: Partial<Room>) => void; origin: [number, number] | null; room: Room
}) {
  const [picked, setPicked] = useState<number[]>([])
  const { map, err, controls } = useCurfewMap(origin, places, room.curfew, room.outing_date)
  const fits = (pid: number) => map?.places.find((x) => x.id === pid)?.fits
  // places that fit before curfew first, then the rest (a late pass may still make them work)
  const sorted = map ? [...places].sort((a, b) => Number(!fits(a.id)) - Number(!fits(b.id))) : places
  const [deadline, setDeadline] = useState('')
  const toggle = (pid: number) =>
    setPicked(picked.includes(pid) ? picked.filter((x) => x !== pid) : picked.length < MAX_SHORTLIST ? [...picked, pid] : picked)
  return (
    <Card>
      <CardHeader><CardTitle>Shortlist places to vote on</CardTitle>
        <CardDescription>Pick 2 to {MAX_SHORTLIST}. Green places can be reached and left in time for curfew; tap one on the map to pick it.</CardDescription></CardHeader>
      <CardContent className="grid gap-3">
        {origin && (
          <>
            {controls}
            <CurfewMapView origin={origin} places={places} map={map} picked={picked} onToggle={toggle} />
            {map && (
              <p className="text-xs text-muted-foreground">
                Reachable within about {Math.round(map.one_way_minutes)} min each way
                {map.estimated_zone && ' (shaded area estimated from distance until the map service key is added)'}.
              </p>
            )}
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          </>
        )}
        <div className="grid max-h-64 gap-1 overflow-y-auto">
          {sorted.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded p-1 text-sm hover:bg-muted">
              <input type="checkbox" aria-label={p.name} checked={picked.includes(p.id)} onChange={() => toggle(p.id)}
                disabled={!picked.includes(p.id) && picked.length >= MAX_SHORTLIST} />
              <span className="mr-auto">{p.name}</span>
              {map && (fits(p.id) ? <Badge variant="secondary">fits curfew</Badge> : <Badge variant="outline">too far</Badge>)}
              <span className="text-xs text-muted-foreground">{p.tags.join(', ')}</span>
            </label>
          ))}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="deadline">Voting closes (optional)</Label>
          <Input id="deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </div>
        <Button disabled={picked.length < 2}
          onClick={() => onStart({ shortlist: picked, status: 'voting', vote_deadline: deadline ? new Date(deadline).toISOString() : null })}>
          Start voting ({picked.length} picked)
        </Button>
      </CardContent>
    </Card>
  )
}

// F4: rank the shortlist, Borda count in the database, ballots private.
function Vote({ room, name, members, ballots, totals, isOrganiser, onVoted, onError }: {
  room: Room; name: (id: number) => string; members: number; ballots: number
  totals: { place_id: number; points: number }[]; isOrganiser: boolean; onVoted: () => void; onError: (e: string) => void
}) {
  const [ranking, setRanking] = useState<number[]>(room.shortlist)
  const [voted, setVoted] = useState(false)
  const [now] = useState(Date.now)
  useEffect(() => {
    supabase.from('votes').select('ranking').eq('room_id', room.id).maybeSingle()
      .then(({ data }) => { if (data) { setRanking(data.ranking); setVoted(true) } })
  }, [room.id])

  async function submit() {
    const { error } = await supabase.from('votes').upsert({ room_id: room.id, ranking })
    if (error) return onError(error.message)
    setVoted(true)
    onVoted()
  }
  async function close() {
    const { error } = await supabase.rpc('close_vote', { rid: room.id })
    if (error) onError(error.message)
    else onVoted()
  }
  const deadlinePassed = room.vote_deadline && new Date(room.vote_deadline).getTime() <= now

  return (
    <Card>
      <CardHeader><CardTitle>Rank the places</CardTitle>
        <CardDescription>
          Top choice first. {ballots} of {members} voted
          {room.vote_deadline && ` · closes ${showDate(room.vote_deadline)}`}
        </CardDescription></CardHeader>
      <CardContent className="grid gap-3">
        <ol className="grid gap-1">
          {ranking.map((pid, i) => (
            <li key={pid} className="flex items-center gap-2 rounded border p-2">
              <span className="w-5 text-sm text-muted-foreground">{i + 1}.</span>
              <span className="mr-auto">{name(pid)}</span>
              <Button size="sm" variant="ghost" aria-label={`Move ${name(pid)} up`} disabled={i === 0}
                onClick={() => setRanking(move(ranking, i, -1))}>↑</Button>
              <Button size="sm" variant="ghost" aria-label={`Move ${name(pid)} down`} disabled={i === ranking.length - 1}
                onClick={() => setRanking(move(ranking, i, 1))}>↓</Button>
            </li>
          ))}
        </ol>
        <Button onClick={submit}>{voted ? 'Update my vote' : 'Submit my vote'}</Button>
        {voted && <Totals totals={totals} name={name} />}
        {(isOrganiser || deadlinePassed) && (
          <Button variant="outline" disabled={ballots === 0} onClick={close}>Close voting and pick the winner</Button>
        )}
      </CardContent>
    </Card>
  )
}

function Totals({ totals, name, final = false }: {
  totals: { place_id: number; points: number }[]; name: (id: number) => string; final?: boolean
}) {
  if (!totals.length) return null
  return (
    <div className="grid gap-1 text-sm">
      <p className="text-muted-foreground">{final ? 'Final points' : 'Points so far'} (ties go to the cheaper place):</p>
      {totals.map((t) => (
        <div key={t.place_id} className="flex justify-between"><span>{name(t.place_id)}</span><span>{t.points}</span></div>
      ))}
    </div>
  )
}
