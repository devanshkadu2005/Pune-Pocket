import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  HOSTEL_CHECK_M, SOS_DIAL, arrivalAfter, countdown, groupCentre, lateMessage, mapsLink, metres, straggler, waNumber, whatsappLink,
} from '@/lib/guardian'
import { api, curfewAfter, fmtMin, toMin, type OutingPlan } from '@/lib/plan'
import { useT } from '@/lib/i18n'
import { alertsOn, needsHomeScreen, pushSupported, turnOnAlerts } from '@/lib/push'
import { supabase, type Room } from '@/lib/supabase'
import type { MapPlace } from './CurfewMap'

type Member = { user_id: string; checked_in_at: string | null; shares_location: boolean; left_at: string | null }
type Spot = { user_id: string; lat: number | null; lng: number | null; at: string }
type Sos = { id: number; user_id: string; lat: number | null; lng: number | null; at: string }
type Risk = { typical_min: number; p90_min: number; leave_by: number; risk: number; level: 'green' | 'amber' | 'red'; measured: boolean }
type Contact = { name: string; phone: string }

const TICK_MS = 30_000
const RISK_EVERY_MS = 120_000
const SHARE_EVERY_MS = 30_000
const BUDDY_LIMIT_M = 300
const LEVEL = { green: 'bg-ok-soft text-ok-ink', amber: 'bg-warn-soft text-warn-ink', red: 'bg-danger-soft text-danger-ink' }
const pt = (lat: number, lng: number) => `SRID=4326;POINT(${lng} ${lat})`
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
const minsToday = (d: Date) => d.getHours() * 60 + d.getMinutes()
const atToday = (min: number, now: Date) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return new Date(d.getTime() + min * 60_000) }

function onePosition(timeout = 5000) {
  return new Promise<[number, number] | null>((ok) => {
    if (!('geolocation' in navigator)) return ok(null)
    navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), () => ok(null), { timeout, maximumAge: 60_000 })
  })
}

// F15 countdown + risk, F16 alert opt-in, F17 running late, F18 buddy check, F19 SOS, F20 check-in board.
export function Guardian({ room, userId, names, places, hostel, isOrganiser, onEnd }: {
  room: Room; userId: string; names: Record<string, string>; places: MapPlace[]; hostel: [number, number] | null
  isOrganiser: boolean; onEnd: () => void
}) {
  const t = useT()
  const [now, setNow] = useState(() => new Date())
  const [crowd, setCrowd] = useState('')
  const [plan, setPlan] = useState<OutingPlan | null>(null)
  const [planLeave, setPlanLeave] = useState<Date | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [spots, setSpots] = useState<Spot[]>([])
  const [sos, setSos] = useState<Sos[]>([])
  const [me, setMe] = useState<{ name: string; contacts: Contact[] }>({ name: '', contacts: [] })
  const [myPos, setMyPos] = useState<[number, number] | null>(null)
  const [risk, setRisk] = useState<Risk | null>(null)
  const [err, setErr] = useState('')
  const lastSent = useRef(0)

  const load = useCallback(async () => {
    const [p, m, l, s] = await Promise.all([
      supabase.from('plans').select('summary,leave_by').eq('room_id', room.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('room_members').select('user_id,checked_in_at,shares_location,left_at').eq('room_id', room.id),
      supabase.from('locations').select('user_id,lat,lng,at').eq('room_id', room.id),
      supabase.from('sos_alerts').select('id,user_id,lat,lng,at').eq('room_id', room.id).is('resolved_at', null).order('at'),
    ])
    if (p.data) { setPlan(p.data.summary as unknown as OutingPlan); setPlanLeave(p.data.leave_by ? new Date(p.data.leave_by) : null) }
    setMembers(m.data ?? [])
    setSpots(l.data ?? [])
    setSos(s.data ?? [])
  }, [room.id])

  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- load() awaits the network before any setState
    load()
    supabase.from('profiles').select('name,emergency_contacts').eq('id', userId).single()
      .then(({ data }) => data && setMe({ name: data.name, contacts: (data.emergency_contacts as Contact[]) ?? [] }))
    const ch = supabase.channel(`guardian:${room.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'locations', filter: `room_id=eq.${room.id}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts', filter: `room_id=eq.${room.id}` }, load)
      .subscribe()
    const t = setInterval(() => setNow(new Date()), TICK_MS)
    return () => { supabase.removeChannel(ch); clearInterval(t) }
  }, [room.id, userId, load])

  const mine = members.find((m) => m.user_id === userId)
  const sharing = room.status === 'active' && !!mine?.shares_location && !mine.checked_in_at

  // F18: while sharing, follow my position and send it (at most every 30 s). Browsers stop this when the
  // phone locks, which is why the alerts come from the server instead.
  useEffect(() => {
    if (!sharing || !('geolocation' in navigator)) return
    const id = navigator.geolocation.watchPosition((p) => {
      const pos: [number, number] = [p.coords.latitude, p.coords.longitude]
      setMyPos(pos)
      if (Date.now() - lastSent.current < SHARE_EVERY_MS) return
      lastSent.current = Date.now()
      supabase.from('locations').upsert({ room_id: room.id, user_id: userId, pos: pt(...pos), at: new Date().toISOString() })
        .then(({ error }) => error && setErr(error.message))
    }, () => setErr('Location is off for this site, so the group cannot see where you are.'), { enableHighAccuracy: true })
    return () => navigator.geolocation.clearWatch(id)
  }, [sharing, room.id, userId])

  // F15: from my live position if I share it, else from the plan's last stop.
  const lastStop = plan?.stops.at(-1)
  const stopPlace = places.find((p) => p.id === lastStop?.id)
  const from: [number, number] | null = myPos ?? (stopPlace?.lat != null && stopPlace.lng != null ? [stopPlace.lat, stopPlace.lng] : null)
  const fromKey = from?.map((x) => x.toFixed(3)).join(',')
  const [riskTick, setRiskTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setRiskTick((x) => x + 1), RISK_EVERY_MS); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (!from || !hostel || room.status !== 'active' || mine?.checked_in_at) return
    const n = minsToday(new Date())
    api<Risk>('/guardian', {
      here: from, hostel, now_min: n, curfew_min: curfewAfter(n, toMin(room.curfew)), people: Math.max(members.length, 1),
      place_name: myPos ? null : lastStop?.name ?? null, rain: plan?.rain ?? false,
    }).then(setRisk, () => setRisk(null))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-ask when the position moves ~100 m, the curfew changes, or every 2 min
  }, [fromKey, hostel, room.curfew, room.status, members.length, riskTick, mine?.checked_in_at])

  const leaveAt = risk ? atToday(risk.leave_by, now) : planLeave
  const curfewAt = atToday(curfewAfter(minsToday(now), toMin(room.curfew)), now)

  async function setSharing(on: boolean) {
    setErr('')
    const { error } = await supabase.from('room_members').update({ shares_location: on }).eq('room_id', room.id).eq('user_id', userId)
    if (error) return setErr(error.message)
    if (!on) { await supabase.from('locations').delete().eq('room_id', room.id).eq('user_id', userId); setMyPos(null) }
    load()
  }

  async function act(q: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await q
    setErr(error?.message ?? '')
    load()
  }

  async function checkIn() {
    setErr('')
    const pos = myPos ?? (await onePosition())
    if (pos && hostel && metres(pos, hostel) > HOSTEL_CHECK_M &&
        !confirm(`You seem to be ${(metres(pos, hostel) / 1000).toFixed(1)} km from the hostel. Check in anyway?`)) return
    const { error } = await supabase.from('room_members').update({ checked_in_at: new Date().toISOString() })
      .eq('room_id', room.id).eq('user_id', userId)
    if (error) setErr(error.message)
    else { setMyPos(null); load() }
  }

  async function raiseSos() {
    if (!confirm('Call 112 and alert everyone in this outing?')) return
    const pos = myPos ?? (await onePosition(3000))
    const { error } = await supabase.from('sos_alerts').insert({ room_id: room.id, ...(pos && { pos: pt(...pos) }) })
    if (error) setErr(error.message)
    api('/alerts/run', {}).catch(() => {}) // push it now instead of waiting for the next minute's run
    load()
    location.href = SOS_DIAL
  }

  const resolveSos = (id: number) => supabase.from('sos_alerts').update({ resolved_at: new Date().toISOString() }).eq('id', id).then(load)

  const name = (id: string) => (id === userId ? 'You' : names[id] || 'Friend')
  const positions = Object.fromEntries(spots.filter((s) => s.lat != null && s.lng != null).map((s) => [s.user_id, [s.lat!, s.lng!] as [number, number]]))
  const centre = groupCentre(positions)
  const away = centre ? straggler(positions, centre, BUDDY_LIMIT_M) : []
  const back = members.filter((m) => m.checked_in_at).length
  const lateMsg = lateMessage(me.name || 'a Pune Pocket user', arrivalAfter(now, risk?.p90_min ?? 30))

  return (
    <>
      {sos.map((a) => (
        <div key={a.id} role="alert" className="grid gap-2 rounded-lg border-2 border-danger bg-danger-soft p-3 text-danger-ink">
          <p className="font-semibold">SOS from {name(a.user_id)} at {clock(a.at)}</p>
          <div className="flex flex-wrap gap-2">
            {a.lat != null && a.lng != null && (
              <Button size="sm" variant="outline" asChild><a href={mapsLink(a.lat, a.lng)} target="_blank" rel="noreferrer">{t('Open location')}</a></Button>
            )}
            {a.user_id !== userId && <Button size="sm" variant="destructive" asChild><a href={SOS_DIAL}>{t('Call 112')}</a></Button>}
            {a.user_id === userId && a.lat != null && a.lng != null && me.contacts.map((c) => (
              <Button key={c.phone} size="sm" variant="outline" asChild>
                <a href={whatsappLink(`SOS: I need help. My location: ${mapsLink(a.lat!, a.lng!)}`, waNumber(c.phone))} target="_blank" rel="noreferrer">
                  Send location to {c.name}</a>
              </Button>
            ))}
            {a.user_id === userId && <Button size="sm" onClick={() => resolveSos(a.id)}>I’m safe now</Button>}
          </div>
        </div>
      ))}

      {room.status === 'active' && !mine?.checked_in_at && (
        <section className="plastic tint-active grid gap-4 p-4" aria-label="Tonight">
          <div className="slip">
            <div className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{leaveAt ? 'Leave by' : 'Curfew'}</span>{lastStop && !myPos && <span className="truncate">from {lastStop.name}</span>}
            </div>
            <p className="mt-1 text-5xl leading-none font-medium tracking-[-0.04em]">{fmtMin(minsToday(leaveAt ?? curfewAt))}</p>
            {leaveAt && <p className="mt-2 font-sans text-base font-medium">{countdown(now, leaveAt)}</p>}
            <div className="slip-stub flex items-center justify-between gap-3 text-sm">
              <span>curfew {fmtMin(minsToday(curfewAt))}</span>
              {mine?.left_at ? <span className="stamp">left {clock(mine.left_at)}</span> : <span className="stamp stamp-grey">not left</span>}
            </div>
          </div>
          <div className="grid gap-3">
            {risk && (
              <div className={`rounded-[var(--radius-input)] p-3 ${LEVEL[risk.level]}`} aria-label={`Chance of being late: ${Math.round(risk.risk * 100)}%`}>
                <div className="grid gap-0.5">
                  <p className="font-heading text-lg font-bold">{risk.level === 'green' ? 'On track' : risk.level === 'amber' ? 'Getting tight' : 'Leave now'}</p>
                  <p className="text-sm tabular-nums">{Math.round(risk.risk * 100)}% chance of being late if you leave now</p>
                </div>
                <div className="mt-2 h-2 rounded-full bg-card/70"><div className="h-2 rounded bg-current" style={{ width: `${Math.min(100, Math.max(3, risk.risk * 100))}%` }} /></div>
                <p className="mt-1 text-xs">Trip home: usually {risk.typical_min} min, up to {risk.p90_min} min on a slow day
                  {!risk.measured && ' (estimate until real travel times are collected)'}.</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" asChild>
                <a href={whatsappLink(lateMsg, me.contacts[0] && waNumber(me.contacts[0].phone))} target="_blank" rel="noreferrer">
                  {t('Running late')}{me.contacts[0] ? ` → ${me.contacts[0].name}` : ''}</a>
              </Button>
              <Button variant="destructive" className="bg-danger text-primary-foreground hover:bg-danger-ink" onClick={raiseSos}>{t('SOS')}</Button>
            </div>
            {mine && (mine.left_at
              ? <p className="text-sm text-muted-foreground">Left at {clock(mine.left_at)}. Tap “I'm back” when you reach the hostel: the trip time helps everyone's next estimate.</p>
              : <Button variant="secondary" onClick={() => act(supabase.from('room_members').update({ left_at: new Date().toISOString(), left_prediction: risk && { p90_min: risk.p90_min, risk: risk.risk } }).eq('room_id', room.id).eq('user_id', userId))}>
                  {t("We're leaving now")}</Button>)}
            {lastStop && (
              <div className="grid gap-1.5">
                <p className="text-sm font-medium">{t('How busy is it here?')} <span className="font-normal text-muted-foreground">({lastStop.name})</span></p>
                <div className="flex gap-1" role="group" aria-label="How busy, 1 quiet to 5 packed">
                  {[1, 2, 3, 4, 5].map((b) => (
                    <Button key={b} size="sm" variant="outline" className="flex-1" aria-label={`${b} of 5${b === 1 ? ', quiet' : b === 5 ? ', packed' : ''}`}
                      onClick={async () => {
                        const { error } = await supabase.from('crowd_reports').insert({ place_id: lastStop.id, busy: b })
                        setCrowd(error ? error.message : 'Thanks! Others will see how busy it gets.')
                      }}>{b}</Button>
                  ))}
                </div>
                {crowd && <p role="status" className="text-xs text-muted-foreground">{crowd}</p>}
              </div>
            )}
            {!me.contacts.length && <p className="text-xs text-muted-foreground">Add your warden’s or a parent’s number in <a className="underline" href="#/settings">Settings</a> to message them in one tap.</p>}
            <AlertsOptIn />
          </div>
        </section>
      )}

      {room.status === 'active' && (
        <Card>
          <CardHeader><CardTitle>{t('Buddy check')}</CardTitle>
            <CardDescription>Off unless you turn it on. Only this outing’s members see it, and it stops when you’re back.</CardDescription></CardHeader>
          <CardContent className="grid gap-2">
            {!mine?.checked_in_at && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!mine?.shares_location} onChange={(e) => setSharing(e.target.checked)} />
                Share my location with this group while the app is open
              </label>
            )}
            {away.length > 0 && (
              <p role="status" className="rounded bg-warn-soft p-2 text-sm text-warn-ink">
                The group is split: {away.map((id) => `${name(id)} is ${Math.round(metres(positions[id], centre!))} m away`).join(', ')}.
              </p>
            )}
            {Object.keys(positions).length > 1 && !away.length && <p className="text-sm">Everyone sharing is together.</p>}
            <ul className="grid gap-1 text-sm">
              {spots.map((s) => (
                <li key={s.user_id} className="flex justify-between">
                  <span>{name(s.user_id)} <span className="mono text-muted-foreground">{clock(s.at)}</span></span>
                  {s.lat != null && s.lng != null && <a className="underline" href={mapsLink(s.lat, s.lng)} target="_blank" rel="noreferrer">map</a>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>{t("Who's back")} ({back} of {members.length})</CardTitle></CardHeader>
        <CardContent className="grid gap-2">
          <ul className="grid gap-1">
            {members.map((m) => {
              const late = m.checked_in_at && new Date(m.checked_in_at) > curfewAt
              return (
                <li key={m.user_id} className="flex items-center justify-between text-sm">
                  <span>{name(m.user_id)}</span>
                  {m.checked_in_at
                    ? <Badge variant={late ? 'destructive' : 'secondary'}>back {clock(m.checked_in_at)}{late && ' (late)'}</Badge>
                    : <Badge variant="outline">out</Badge>}
                </li>
              )
            })}
          </ul>
          {room.status === 'active' && !mine?.checked_in_at && <Button onClick={checkIn}>{t("I'm back at the hostel")}</Button>}
          {room.status === 'done' && <p className="text-sm text-muted-foreground">This outing is over. Shared locations have been deleted.</p>}
          {room.status === 'active' && isOrganiser && <Button variant="outline" onClick={onEnd}>{t('End the outing for everyone')}</Button>}
        </CardContent>
      </Card>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </>
  )
}

export function AlertsOptIn() {
  const [on, setOn] = useState<boolean | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { alertsOn().then(setOn) }, [])
  if (!pushSupported()) return <p className="text-xs text-muted-foreground">This browser can’t receive leave-time alerts; keep the app open instead.</p>
  if (on) return <p className="text-xs text-muted-foreground">Alerts are on: 30 and 15 min before leave time, at it, if you’re late, and for any SOS.</p>
  return (
    <div className="grid gap-1">
      <Button variant="secondary" onClick={() => turnOnAlerts().then(() => setOn(true), (e: Error) => setErr(e.message))}>Turn on leave-time alerts</Button>
      {needsHomeScreen() && <p className="text-xs text-muted-foreground">On iPhone, first tap Share → Add to Home Screen, then open Pune Pocket from there.</p>}
      {err && <p role="alert" className="text-xs text-destructive">{err}</p>}
    </div>
  )
}
