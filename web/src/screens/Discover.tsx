import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { isOpen } from '@/lib/hours'
import { useT } from '@/lib/i18n'
import { api } from '@/lib/plan'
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
  const [ratings, setRatings] = useState<Record<number, { rating: number; reviews: number }>>({})
  const [picks, setPicks] = useState<{ ids: number[]; basis: string } | null>(null)
  const t = useT()

  useEffect(() => {
    supabase.from('places').select('*, place_hours(*)').order('name').then(({ data }) => setPlaces((data as PlaceWithHours[]) ?? []))
    supabase.from('events').select('*').gte('starts_at', new Date().toISOString()).order('starts_at').limit(20)
      .then(({ data }) => setEvents(data ?? []))
    supabase.rpc('place_ratings', undefined, { get: true }).then(({ data }) => setRatings(Object.fromEntries((data ?? []).map((r) => [r.place_id, { rating: Number(r.rating), reviews: Number(r.reviews) }]))))
    supabase.auth.getSession().then(({ data }) => data.session &&
      api<{ place_ids: number[]; basis: string }>('/picks', {}, undefined, data.session.access_token)
        .then((r) => setPicks({ ids: r.place_ids, basis: r.basis }), () => setPicks(null)))
  }, [])

  const [now] = useState(() => new Date())
  const shown = places
    .map((p) => ({ ...p, open: isOpen(p.place_hours, now) }))
    .filter((p) => (!mood || p.tags.includes(mood)) && (!openNow || p.open === true))

  return (
    <>
      <h1 className="text-xl font-bold">{t('Discover')}</h1>
      {picks && picks.ids.length > 0 && (
        <Card className="gap-2 py-3">
          <CardHeader className="px-4"><CardTitle className="text-base">{t('Picked for you')}</CardTitle></CardHeader>
          <CardContent className="grid gap-1 px-4 text-sm">
            <span className="text-muted-foreground">{picks.basis === 'similar' ? 'Liked by students who rate places like you do.' : 'Matches the moods you usually pick. Rate places to get picks from students like you.'}</span>
            <span className="font-medium">{picks.ids.map((id) => places.find((p) => p.id === id)?.name).filter(Boolean).join(', ')}</span>
          </CardContent>
        </Card>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter places">
        {MOODS.map((m) => (
          <Button key={m} size="sm" variant={mood === m ? 'default' : 'outline'} aria-pressed={mood === m}
            onClick={() => setMood(mood === m ? null : m)}>{m}</Button>
        ))}
        <Button size="sm" variant={openNow ? 'default' : 'outline'} aria-pressed={openNow} onClick={() => setOpenNow(!openNow)}>
          {t('Open now')}
        </Button>
      </div>
      {openNow && shown.length === 0 && (
        <p className="text-sm text-muted-foreground">No place has verified opening hours yet, so “open now” can’t show anything.</p>
      )}
      <div className="grid gap-2">
        {shown.map((p) => (
          <Card key={p.id} className="gap-2 py-3">
            <CardHeader className="px-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="mr-auto">{p.name}</span>
                {p.open === true && <Badge>Open</Badge>}
                {p.open === false && <Badge variant="outline">Closed</Badge>}
                {ratings[p.id] && <Badge variant="outline" aria-label={`Rated ${ratings[p.id].rating} of 5 by ${ratings[p.id].reviews} students`}>★ {ratings[p.id].rating}</Badge>}
                {!p.verified && <Badge variant="outline" className="text-muted-foreground">Unverified</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 px-4 text-sm text-muted-foreground">
              <span>{p.tags.join(', ')}</span>
              {p.price_min != null && <span>₹{p.price_min} to ₹{p.price_max} per person</span>}
              {p.student_discount && <span>Student discount: {p.student_discount}</span>}
              {p.best_time && <span>Best time: {p.best_time}</span>}
              {p.tips && <span>Tip: {p.tips}</span>}
              {p.open === null && <span>Opening hours not verified yet</span>}
              <PlaceMore id={p.id} />
            </CardContent>
          </Card>
        ))}
      </div>

      <h2 className="mt-2 font-semibold">{t("This week's events")}</h2>
      {events.length === 0 ? <p className="text-sm text-muted-foreground">No events posted yet. The team adds them each week.</p>
        : events.map((e) => (
          <Card key={e.id} className="gap-1 py-3">
            <CardContent className="grid gap-1 px-4 text-sm">
              <span className="font-medium">{e.title}</span>
              <span className="text-muted-foreground"><span className="mono">{showDate(e.starts_at)}</span>{e.venue && <><br />{e.venue}</>}</span>
              {e.link && <a className="underline" href={e.link} target="_blank" rel="noreferrer">Details</a>}
            </CardContent>
          </Card>
        ))}
    </>
  )
}

type Tip = { rating: number; tip: string; name: string; at: string }

// F29 how busy by hour today, F30 tips + rate it. Loaded only when opened.
function PlaceMore({ id }: { id: number }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [crowd, setCrowd] = useState<{ hour: number; level: number; reports: number }[]>([])
  const [tips, setTips] = useState<Tip[]>([])
  const [rating, setRating] = useState(0)
  const [tip, setTip] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!open) return
    supabase.rpc('crowd_by_hour', { pid: id, dow: new Date().getDay() }).then(({ data }) => setCrowd((data ?? []).map((c) => ({ ...c, level: Number(c.level), reports: Number(c.reports) }))))
    supabase.rpc('place_tips', { pid: id }).then(({ data }) => setTips(data ?? []))
    supabase.from('reviews').select('rating, tip').eq('place_id', id).maybeSingle().then(({ data }) => { if (data) { setRating(data.rating); setTip(data.tip ?? '') } })
  }, [open, id])
  async function rate(e: React.FormEvent) {
    e.preventDefault()
    const { data } = await supabase.auth.getUser()
    const { error } = await supabase.from('reviews').upsert({ place_id: id, user_id: data.user?.id, rating, tip: tip.trim() || null, approved: false }, { onConflict: 'place_id,user_id' })
    setMsg(error ? error.message : 'Thanks! It shows once the team has checked it.')
  }
  return (
    <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} className="mt-1">
      <summary className="cursor-pointer text-foreground">Tips, crowd and rating</summary>
      {open && (
        <div className="mt-2 grid gap-3">
          <div>
            <p className="font-medium text-foreground">How busy it gets today</p>
            {crowd.length ? (
              <div className="mt-1 flex h-16 items-end gap-0.5" role="img" aria-label={crowd.map((c) => `${c.hour}:00 level ${c.level} of 5`).join(', ')}>
                {crowd.map((c) => (
                  <div key={c.hour} className="flex flex-1 flex-col items-center gap-0.5">
                    <div className="w-full rounded-t bg-primary/70" style={{ height: `${(c.level / 5) * 48}px` }} title={`${c.hour}:00, ${c.level} of 5, ${c.reports} reports`} />
                    <span className="text-[10px]">{c.hour}</span>
                  </div>
                ))}
              </div>
            ) : <p>No crowd reports for today’s weekday yet. Tap “How busy is it here?” during an outing.</p>}
          </div>
          {tips.length > 0 && <ul className="grid gap-1">{tips.map((x, i) => <li key={i}>“{x.tip}” <span className="text-xs">· {x.name}, {'★'.repeat(x.rating)}</span></li>)}</ul>}
          <form onSubmit={rate} className="grid gap-2">
            <div className="flex gap-1" role="radiogroup" aria-label={t('Rate it')}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Button key={n} type="button" size="sm" variant={rating >= n ? 'default' : 'outline'} role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setRating(n)}>★</Button>
              ))}
            </div>
            <Input aria-label="Tip for other students" maxLength={280} value={tip} onChange={(e) => setTip(e.target.value)} placeholder="A tip for other students (optional)" />
            <Button type="submit" size="sm" disabled={!rating}>{t('Save')}</Button>
            {msg && <p role="status">{msg}</p>}
          </form>
        </div>
      )}
    </details>
  )
}
