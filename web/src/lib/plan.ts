// Talking to the logic service (api/), plus the minute maths the planner screens share.
// Times are minutes after midnight on the outing date; past midnight goes above 1440.

const API = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

export async function api<T>(path: string, body: unknown, signal?: AbortSignal, token?: string): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body), signal,
  })
  if (!r.ok) throw new Error(`Planner service error ${r.status}`)
  return r.json()
}

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
export const fmtMin = (min: number) => {
  const m = Math.round(min) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
/** A curfew earlier than the start time means after midnight (e.g. start 18:00, curfew 00:30). */
export const curfewAfter = (start: number, curfew: number) => (curfew <= start ? curfew + 1440 : curfew)

type HoursRow = { place_id: number; weekday: number; opens: string; closes: string }
type PlaceRow = { id: number; name: string; lat: number | null; lng: number | null; tags: string[]; price_min: number | null }

/** Shape places for the API; places without coordinates are dropped (they can't be routed). */
export function apiPlaces(places: PlaceRow[], hours: HoursRow[]) {
  return places.filter((p) => p.lat != null && p.lng != null).map((p) => ({
    id: p.id, name: p.name, lat: p.lat!, lng: p.lng!, tags: p.tags, price_min: p.price_min,
    hours: hours.filter((h) => h.place_id === p.id).map(({ weekday, opens, closes }) => ({ weekday, opens: opens.slice(0, 5), closes: closes.slice(0, 5) })),
  }))
}

export type CurfewMap = {
  one_way_minutes: number
  estimated_zone: boolean
  zone: { type: 'circle'; center: [number, number]; radius_km: number } | { type: 'polygon'; geojson: GeoJSON.GeoJsonObject }
  places: { id: number; there_min: number; back_min: number; measured: boolean; fits: boolean }[]
}

export type Leg = {
  from: number | 'home'; to: number | 'home'; mode: 'walk' | 'ride' | 'metro' | 'bus'
  minutes: number; km: number; per_person: number; mix?: Record<string, number>; stations?: string[]
}
export type OutingPlan = {
  stops: { id: number; name: string; arrive: number; leave: number }[]
  legs: Leg[]
  leave_by?: number
  home_at?: number
  curfew?: number
  cost_per_person?: number
  rain: boolean
  warnings: string[]
  problem?: string
}

/** Safety margin before curfew → colour, same bands the guardian uses later. */
export const marginBand = (minutes: number) => (minutes >= 30 ? 'green' : minutes >= 15 ? 'amber' : 'red')

export function describeLeg(l: Leg) {
  if (l.mode === 'walk') return 'Walk'
  if (l.mode === 'metro') return `Metro ${l.stations?.join(' → ') ?? ''}`.trim()
  if (l.mode === 'bus') return 'Bus'
  const mix = Object.entries(l.mix ?? {}).filter(([, n]) => n > 0).map(([v, n]) => `${n} ${v}${n > 1 ? 's' : ''}`)
  return mix.join(' + ') || 'Ride'
}

/** Clock time on an evening outing's timeline: morning hours mean after midnight (00:30 → 24:30). */
export const evening = (min: number) => (min < 12 * 60 ? min + 1440 : min)
