// F15 countdown, F17 running-late message, F19 SOS. Pure functions so they are testable and work offline.
export type Level = 'green' | 'amber' | 'red'

export const leaveBy = (curfew: Date, returnMinutes: number, bufferMin = 15, rainExtraMin = 0) =>
  new Date(curfew.getTime() - (returnMinutes + bufferMin + rainExtraMin) * 60_000)

export function countdown(now: Date, leave: Date): string {
  const min = Math.floor((leave.getTime() - now.getTime()) / 60_000)
  if (min < 0) return `You're ${-min} min late`
  const h = Math.floor(min / 60)
  return `Leave in ${h ? `${h} h ` : ''}${min % 60} min`
}

/** Next alert to schedule: 30 min, 15 min, at leave time, then late (F16). Returns times still in the future. */
export const alertTimes = (leave: Date, now = new Date()) =>
  [-30, -15, 0, 5].map((m) => new Date(leave.getTime() + m * 60_000)).filter((t) => t > now)

export const lateMessage = (who: string, newArrival: string) =>
  `Hi, this is ${who}. I'm running late and will reach the hostel by ${newArrival}. I'm safe and with friends.`

export const whatsappLink = (text: string, phone?: string) =>
  `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`

export const SOS_DIAL = 'tel:112'
export const mapsLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat},${lng}`

/** Haversine metres: buddy check (F18) when PostGIS isn't in reach (offline). */
export function metres(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, R = 6371000
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export const straggler = (pos: Record<string, [number, number]>, centre: [number, number], limitM = 300) =>
  Object.entries(pos).filter(([, p]) => metres(p, centre) > limitM).map(([n]) => n)
