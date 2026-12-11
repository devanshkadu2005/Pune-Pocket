// F32 outbox: expenses added with no internet are kept on the phone and sent when it's back online.
import { supabase } from './supabase'

const KEY = 'pp-outbox'
type Job = { id: string; fn: 'add_expense'; args: Record<string, unknown> }

export function pending(): Job[] {
  try {
    const jobs = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(jobs) ? jobs.filter((j) => j?.id && j.fn === 'add_expense' && j.args) : []
  } catch {
    return []   // a damaged queue must not stop the app opening
  }
}
const save = (jobs: Job[]) => localStorage.setItem(KEY, JSON.stringify(jobs))

/** True when the request never reached the server (offline, DNS, server down): safe to queue and retry. */
export const isNetworkError = (e: { message?: string } | null) => !navigator.onLine || /failed to fetch|network|load failed/i.test(e?.message ?? '')

export function enqueue(fn: Job['fn'], args: Job['args']) {
  save([...pending(), { id: crypto.randomUUID(), fn, args }])
}

let flushing = false
/** Sends queued jobs in order; stops at the first network failure, drops jobs the server rejects (and reports them). */
export async function flush(): Promise<{ sent: number; rejected: string[] }> {
  const out = { sent: 0, rejected: [] as string[] }
  if (flushing || !navigator.onLine) return out
  flushing = true
  try {
    for (const job of pending()) {
      const { error } = await supabase.rpc(job.fn, job.args as never)
      if (error && isNetworkError(error)) break
      if (error) out.rejected.push(error.message)
      else out.sent++
      save(pending().filter((j) => j.id !== job.id))
    }
  } finally {
    flushing = false
  }
  return out
}
