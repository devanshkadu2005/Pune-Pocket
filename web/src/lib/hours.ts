// F13 "open now". weekday: 0 = Sunday (matches JS getDay and the place_hours table). Times "HH:MM[:SS]".
export type Hours = { weekday: number; opens: string; closes: string }

const mins = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** null = hours not verified yet. Handles places that close after midnight (closes < opens). */
export function isOpen(hours: Hours[], now: Date): boolean | null {
  if (!hours.length) return null
  const t = now.getHours() * 60 + now.getMinutes()
  const today = now.getDay()
  const yesterday = (today + 6) % 7
  return hours.some((h) => {
    const o = mins(h.opens), c = mins(h.closes)
    if (c > o) return h.weekday === today && t >= o && t < c
    return (h.weekday === today && t >= o) || (h.weekday === yesterday && t < c) // spans midnight
  })
}
