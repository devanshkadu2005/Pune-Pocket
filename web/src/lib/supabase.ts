import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
if (!url || !key) throw new Error('Copy web/.env.example to web/.env.local and fill in the Supabase URL and anon key')

/** F32: database reads are fresh when online; with no internet the last copy is shown (saved plans, balances, places).
 *  Cached in the page (not the service worker, which can't always reach another origin). Cleared at sign-out. */
export const DATA_CACHE = 'pp-data'
async function offlineFirstFallback(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = new Request(input, init)
  if (req.method !== 'GET' || !req.url.includes('/rest/v1/') || typeof caches === 'undefined') return fetch(req)
  try {
    const res = await fetch(req)
    if (res.ok) { const copy = res.clone(); caches.open(DATA_CACHE).then((c) => c.put(req.url, copy)).catch(() => {}) }
    return res
  } catch (e) {
    const hit = await caches.match(req.url)
    if (hit) return hit
    throw e
  }
}

export const supabase = createClient<Database>(url, key, { global: { fetch: offlineFirstFallback } })

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Room = Tables<'rooms'>
export type Place = Tables<'places'>
