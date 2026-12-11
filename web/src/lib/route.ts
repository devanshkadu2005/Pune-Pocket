// Hash routes, so a room link works from WhatsApp with no server routing: https://host/#/room/<uuid>
import { useEffect, useState } from 'react'

export type Route = { name: 'home' } | { name: 'discover' } | { name: 'settings' } | { name: 'room'; id: string } | { name: 'money'; id?: string } | { name: 'admin' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseRoute(hash: string): Route {
  const [, a, b] = hash.replace(/^#/, '').split('/')
  if (a === 'room' && b && UUID.test(b)) return { name: 'room', id: b.toLowerCase() }
  if (a === 'discover') return { name: 'discover' }
  if (a === 'settings') return { name: 'settings' }
  if (a === 'admin') return { name: 'admin' }
  if (a === 'money') return b && UUID.test(b) ? { name: 'money', id: b.toLowerCase() } : { name: 'money' }
  return { name: 'home' }
}

/** "14 Dec 2026, 6:30 pm": Indian day-month order, used for every date shown to students. */
export const showDate = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

export const roomLink = (id: string, origin = location.origin) => `${origin}/#/room/${id}`

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash))
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return route
}

/** Move one item up (-1) or down (+1) in a ranked list; out-of-range moves return the list unchanged. */
export function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
