import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { isOpen } from '@/lib/hours'
import { showDate } from '@/lib/route'
import { supabase, type Place, type Tables } from '@/lib/supabase'

const MOODS = ['food', 'shopping', 'chill', 'sightseeing']
type PlaceWithHours = Place & { place_hours: Tables<'place_hours'>[] }

// F13 discovery + F14 events board.
export default function Discover() {
  const [places, setPlaces] = useState<PlaceWithHours[]>([])
  const [events, setEvents] = useState<Tables<'events'>[]>([])
  const [mood, setMood] = useState<string | null>(null)
  const [openNow, setOpenNow] = useState(false)

  useEffect(() => {
    supabase.from('places').select('*, place_hours(*)').order('name').then(({ data }) => setPlaces((data as PlaceWithHours[]) ?? []))
    supabase.from('events').select('*').gte('starts_at', new Date().toISOString()).order('starts_at').limit(20)
      .then(({ data }) => setEvents(data ?? []))
  }, [])

  const [now] = useState(() => new Date())
  const shown = places
    .map((p) => ({ ...p, open: isOpen(p.place_hours, now) }))
    .filter((p) => (!mood || p.tags.includes(mood)) && (!openNow || p.open === true))

  return (
    <>
      <h1 className="text-xl font-bold">Discover</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter places">
        {MOODS.map((m) => (
          <Button key={m} size="sm" variant={mood === m ? 'default' : 'outline'} aria-pressed={mood === m}
            onClick={() => setMood(mood === m ? null : m)}>{m}</Button>
        ))}
        <Button size="sm" variant={openNow ? 'default' : 'outline'} aria-pressed={openNow} onClick={() => setOpenNow(!openNow)}>
          Open now
        </Button>
      </div>
      {openNow && shown.length === 0 && (
        <p className="text-sm text-muted-foreground">No place has verified opening hours yet, so "open now" can't show anything.</p>
      )}
      <div className="grid gap-2">
        {shown.map((p) => (
          <Card key={p.id} className="gap-2 py-3">
            <CardHeader className="px-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="mr-auto">{p.name}</span>
                {p.open === true && <Badge>Open</Badge>}
                {p.open === false && <Badge variant="outline">Closed</Badge>}
                {!p.verified && <Badge variant="secondary">Unverified</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 px-4 text-sm text-muted-foreground">
              <span>{p.tags.join(' · ')}</span>
              {p.price_min != null && <span>₹{p.price_min}–{p.price_max} per person</span>}
              {p.student_discount && <span>Student discount: {p.student_discount}</span>}
              {p.best_time && <span>Best time: {p.best_time}</span>}
              {p.tips && <span>Tip: {p.tips}</span>}
              {p.open === null && <span>Opening hours not verified yet</span>}
            </CardContent>
          </Card>
        ))}
      </div>

      <h2 className="mt-2 font-semibold">This week's events</h2>
      {events.length === 0 ? <p className="text-sm text-muted-foreground">No events posted yet. The team adds them each week.</p>
        : events.map((e) => (
          <Card key={e.id} className="gap-1 py-3">
            <CardContent className="grid gap-1 px-4 text-sm">
              <span className="font-medium">{e.title}</span>
              <span className="text-muted-foreground">{showDate(e.starts_at)}{e.venue && ` · ${e.venue}`}</span>
              {e.link && <a className="underline" href={e.link} target="_blank" rel="noreferrer">Details</a>}
            </CardContent>
          </Card>
        ))}
    </>
  )
}
