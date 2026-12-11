import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { api, curfewAfter, fmtMin, toMin, type CurfewMap } from '@/lib/plan'
import { selectClass } from './Home'

export type MapPlace = { id: number; name: string; lat: number | null; lng: number | null; tags: string[]; price_min: number | null }

const todayISO = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time

// F7: shade everywhere the group can reach and get back from before curfew; colour each place.
// eslint-disable-next-line react/only-export-components -- the hook and the map view belong together
export function useCurfewMap(origin: [number, number] | null, places: MapPlace[], curfew: string, outingDate: string) {
  const [start, setStart] = useState(() => {
    const now = new Date()
    return outingDate === todayISO() ? fmtMin(now.getHours() * 60 + now.getMinutes()) : '17:00'
  })
  const [stay, setStay] = useState(90)
  const [map, setMap] = useState<CurfewMap | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!origin || !places.length) return
    const ctl = new AbortController()
    const now = toMin(start)
    api<CurfewMap>('/curfew-map', {
      origin, now_min: now, curfew_min: curfewAfter(now, toMin(curfew)), stay,
      places: places.filter((p) => p.lat != null).map(({ id, name, lat, lng, tags, price_min }) => ({ id, name, lat, lng, tags, price_min })),
    }, ctl.signal).then((m) => { setMap(m); setErr('') }, (e) => e.name !== 'AbortError' && setErr(e.message))
    return () => ctl.abort()
  }, [origin, places, curfew, start, stay])

  const controls = (
    <div className="grid grid-cols-2 gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="start">Leaving at</Label>
        <Input id="start" type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="stay">Time there</Label>
        <select id="stay" className={selectClass} value={stay} onChange={(e) => setStay(Number(e.target.value))}>
          {[45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m >= 60 ? `${m / 60} h` : `${m} min`}</option>)}
        </select>
      </div>
    </div>
  )
  return { map, err, controls }
}

export function CurfewMapView({ origin, places, map, picked, onToggle }: {
  origin: [number, number]; places: MapPlace[]; map: CurfewMap | null; picked: number[]; onToggle: (id: number) => void
}) {
  const div = useRef<HTMLDivElement>(null)
  const lmap = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const fitted = useRef<CurfewMap | null>(null)
  const toggle = useRef(onToggle)
  useEffect(() => { toggle.current = onToggle })

  useEffect(() => {
    const m = L.map(div.current!, { zoomControl: true }).setView(origin, 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    lmap.current = m
    return () => { m.remove(); lmap.current = null }
  }, [origin])

  useEffect(() => {
    const g = layer.current
    if (!g || !map) return
    g.clearLayers()
    const zoneStyle = { color: '#16a34a', weight: 2, fillOpacity: 0.15 }
    const zone = map.zone.type === 'circle'
      ? L.circle(map.zone.center, { ...zoneStyle, radius: map.zone.radius_km * 1000 })
      : L.geoJSON(map.zone.geojson, { style: zoneStyle })
    zone.addTo(g)
    if (fitted.current !== map) { // zoom to the zone when it changes, not when a place is picked
      fitted.current = map
      if (zone.getBounds().isValid()) lmap.current?.fitBounds(zone.getBounds(), { padding: [8, 8] })
    }
    L.circleMarker(origin, { radius: 7, color: '#1d4ed8', fillOpacity: 1 }).bindTooltip('Hostel').addTo(g)
    for (const p of places) {
      const info = map.places.find((x) => x.id === p.id)
      if (!info || p.lat == null || p.lng == null) continue
      const on = picked.includes(p.id)
      L.circleMarker([p.lat, p.lng], {
        radius: on ? 9 : 6, weight: on ? 3 : 1, color: on ? '#1d4ed8' : info.fits ? '#16a34a' : '#9ca3af',
        fillColor: info.fits ? '#22c55e' : '#d1d5db', fillOpacity: 0.9,
      }).bindTooltip(`${p.name}: ~${info.there_min} min there, back within ${info.back_min} min${info.fits ? '' : ' (too far for curfew)'}`)
        .on('click', () => toggle.current(p.id)).addTo(g)
    }
  }, [map, places, picked, origin])

  return <div ref={div} className="h-64 w-full rounded border" role="application" aria-label="Curfew map: green places fit before curfew" />
}
