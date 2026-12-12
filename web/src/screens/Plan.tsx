import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { api, apiPlaces, curfewAfter, describeLeg, evening, fmtMin, marginBand, toMin, type OutingPlan } from '@/lib/plan'
import { supabase, type Room } from '@/lib/supabase'
import type { MapPlace } from './CurfewMap'
import { selectClass } from './Home'

type Prefs = { food: string; moods: string[]; walk_limit_m: number | null; budget: number; people: number; own: boolean }
const BAND = { green: 'bg-ok-soft text-ok-ink', amber: 'bg-warn-soft text-warn-ink', red: 'bg-danger-soft text-danger-ink' }
const DEBOUNCE_MS = 300

/** Minutes after midnight on the outing date (IST) → timestamp. */
const atIST = (date: string, min: number) => new Date(new Date(`${date}T00:00:00+05:30`).getTime() + min * 60000).toISOString()

// F8 itinerary + F9/F10 transport + F11 weather + F12 what-if, around the group's voted winner.
export function PlanEvening({ room, origin, places, members, isOrganiser, savedTick, onSaved, onStart }: {
  room: Room; origin: [number, number]; places: MapPlace[]; members: number; isOrganiser: boolean; savedTick: number
  onSaved: () => void; onStart: () => void
}) {
  const curfew0 = evening(toMin(room.curfew)) // a 00:30 late pass is 24:30 on the outing's timeline
  const [start, setStart] = useState(17 * 60)
  const [curfew, setCurfew] = useState(curfew0)
  const [weather, setWeather] = useState<'forecast' | 'dry' | 'rain'>('forecast')
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [hours, setHours] = useState<{ place_id: number; weekday: number; opens: string; closes: string }[]>([])
  const [plan, setPlan] = useState<OutingPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState<{ summary: OutingPlan; created_at: string } | null>(null)

  useEffect(() => {
    // Group prefs (strictest food, every mood, lowest budget) once 3 people have entered them; until then, my own.
    Promise.all([
      supabase.rpc('room_group_prefs', { rid: room.id }),
      supabase.from('private_prefs').select('*').eq('room_id', room.id).maybeSingle(),
      supabase.from('place_hours').select('place_id,weekday,opens,closes'),
    ]).then(([g, mine, h]) => {
      const group = g.data?.[0]
      if (group) setPrefs({ ...group, own: false })
      else if (mine.data) setPrefs({ food: mine.data.food, moods: [mine.data.mood], walk_limit_m: mine.data.walk_limit_m, budget: mine.data.budget, people: members, own: true })
      setHours(h.data ?? [])
    })
  }, [room.id, members])

  // The organiser's saved plan, refreshed live when they save a new one.
  useEffect(() => {
    supabase.from('plans').select('summary,created_at').eq('room_id', room.id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => data && setSaved(data as unknown as { summary: OutingPlan; created_at: string }))
  }, [room.id, savedTick])

  useEffect(() => {
    if (!prefs || !room.winner_place) return
    const ctl = new AbortController()
    const t = setTimeout(() => {
      setBusy(true)
      api<OutingPlan>('/plan-outing', {
        origin, places: apiPlaces(places, hours), winner_id: room.winner_place, people: Math.max(prefs.people, members),
        budget: prefs.budget, date: room.outing_date, start_min: start, curfew_min: curfewAfter(start, curfew),
        food: prefs.food, moods: prefs.moods, walk_limit_m: prefs.walk_limit_m,
        rain: weather === 'forecast' ? null : weather === 'rain',
      }, ctl.signal).then((p) => { setPlan(p); setErr('') }, (e) => e.name !== 'AbortError' && setErr(e.message))
        .finally(() => setBusy(false))
    }, DEBOUNCE_MS)
    return () => { clearTimeout(t); ctl.abort() }
  }, [prefs, hours, places, origin, room.winner_place, room.outing_date, members, start, curfew, weather])

  async function save() {
    if (!plan?.stops.length) return
    const { error } = await supabase.from('plans').insert({
      room_id: room.id, stops: plan.stops, vehicles: plan.legs, leave_by: atIST(room.outing_date, plan.leave_by!), summary: plan,
    })
    if (error) return setErr(error.message)
    setSaved({ summary: plan, created_at: new Date().toISOString() })
    onSaved()
  }

  if (!prefs) return (
    <Card><CardHeader><CardTitle>Plan the evening</CardTitle>
      <CardDescription>Save your preferences above first; the planner uses the group’s budget, food and walking limits.</CardDescription></CardHeader></Card>
  )

  const margin = plan?.home_at != null ? curfewAfter(start, curfew) - plan.home_at : null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan the evening</CardTitle>
        <CardDescription>
          ₹{prefs.budget} each, {prefs.food === 'any' ? 'any food' : prefs.food}, {prefs.people} people
          {prefs.own && ' (your own preferences until 3 people have entered theirs)'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {saved && (
          <p className="rounded bg-muted p-2 text-sm">
            Saved plan: leave by <b>{fmtMin(saved.summary.leave_by!)}</b>, home {fmtMin(saved.summary.home_at!)},
            about ₹{saved.summary.cost_per_person} each ({saved.summary.stops.map((s) => s.name).join(' → ')}).
          </p>
        )}
        {saved && isOrganiser && (
          <Button onClick={onStart}>Start the outing: everyone gets the countdown and alerts</Button>
        )}

        <fieldset className="grid gap-3 rounded border p-3">
          <legend className="px-1 text-sm font-medium">What if…</legend>
          <div className="grid gap-1">
            <Label htmlFor="wi-start">We leave the hostel at {fmtMin(start)}</Label>
            <input id="wi-start" type="range" min={12 * 60} max={curfew0 - 60} step={15} value={Math.min(start, curfew0 - 60)}
              onChange={(e) => setStart(Number(e.target.value))} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="wi-curfew">Curfew is {fmtMin(curfew)}{curfew > curfew0 && ' (late pass)'}</Label>
            <input id="wi-curfew" type="range" min={curfew0} max={curfew0 + 120} step={15} value={curfew}
              onChange={(e) => setCurfew(Number(e.target.value))} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="wi-weather">Weather</Label>
            <select id="wi-weather" className={selectClass} value={weather} onChange={(e) => setWeather(e.target.value as typeof weather)}>
              <option value="forecast">Use the forecast</option><option value="dry">Assume dry</option><option value="rain">Assume rain</option>
            </select>
          </div>
        </fieldset>

        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        {plan && (
          <div className={`grid gap-3 ${busy ? 'opacity-60' : ''}`} aria-busy={busy}>
            {plan.stops.length > 0 && margin != null && (
              <div className={`rounded p-3 ${BAND[marginBand(margin)]}`}>
                <p className="text-lg font-semibold">Leave {plan.stops.at(-1)!.name} by {fmtMin(plan.leave_by!)} at the latest</p>
                <p className="text-sm">Planned: leave at {fmtMin(plan.stops.at(-1)!.leave)}, home by {fmtMin(plan.home_at!)} even on a slow trip back
                  ({Math.round(margin)} min before curfew). About ₹{plan.cost_per_person} each.
                  {plan.rain && ' Rain expected: no bike taxis, and the latest leave time is 10 min earlier.'}</p>
              </div>
            )}
            {plan.problem && <p role="alert" className="rounded bg-danger-soft p-3 text-sm text-danger-ink">{plan.problem}</p>}
            <ol className="grid gap-1">
              {plan.legs.map((l, i) => (
                <li key={i} className="grid gap-1">
                  <p className="pl-6 text-xs text-muted-foreground">
                    Then {describeLeg(l)}: <span className="mono">{Math.round(l.minutes)} min, {l.km} km{l.per_person > 0 && `, ₹${Math.round(l.per_person)} each`}</span>
                  </p>
                  {plan.stops[i] && (
                    <div className="flex items-center gap-2 rounded border p-2">
                      <span className="w-12 text-sm tabular-nums">{fmtMin(plan.stops[i].arrive)}</span>
                      <span className="mr-auto font-medium">{plan.stops[i].name}</span>
                      <span className="text-xs text-muted-foreground">until {fmtMin(plan.stops[i].leave)}</span>
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {plan.warnings.length > 0 && (
              <ul className="grid gap-1 text-xs text-muted-foreground">
                {plan.warnings.map((w) => <li key={w}><Badge variant="outline" className="mr-1">estimate</Badge>{w}</li>)}
              </ul>
            )}
            {isOrganiser && plan.stops.length > 0 && <Button onClick={save}>Save this plan for the group</Button>}
          </div>
        )}
        {!plan && !err && <p className="text-sm text-muted-foreground">Planning…</p>}
      </CardContent>
    </Card>
  )
}
