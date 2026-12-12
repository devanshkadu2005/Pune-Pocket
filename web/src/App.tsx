import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Button } from '@/components/ui/button'
import { Compass, Home as HomeIcon, Settings as Cog, Wallet } from 'lucide-react'
import { DATA_CACHE, supabase } from '@/lib/supabase'
import { useRoute } from '@/lib/route'
import { LANGS, setLang, useT, type Lang } from '@/lib/i18n'
import { flush, pending } from '@/lib/outbox'
import Login, { SetPassword } from '@/screens/Login'
import Home from '@/screens/Home'
const RoomScreen = lazy(() => import('@/screens/Room')) // map + planner load only when an outing is opened
const Discover = lazy(() => import('@/screens/Discover'))
const Settings = lazy(() => import('@/screens/Settings'))
const Money = lazy(() => import('@/screens/Money'))
const Admin = lazy(() => import('@/screens/Admin'))

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const route = useRoute()
  const t = useT()
  const [admin, setAdmin] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [synced, setSynced] = useState('')
  const [recovery, setRecovery] = useState(false)   // opened a "reset password" link

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'PASSWORD_RECOVERY') setRecovery(true) })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return
    supabase.from('profiles').select('is_admin, language').eq('id', session.user.id).single().then(({ data }) => {
      setAdmin(!!data?.is_admin)
      if (data?.language && !localStorage.getItem('pp-lang')) setLang(data.language as Lang)
    })
    const sync = async () => {
      setOnline(navigator.onLine)
      if (!navigator.onLine || !pending().length) return
      const r = await flush()
      setSynced(r.sent || r.rejected.length ? `Synced ${r.sent} saved expense${r.sent === 1 ? '' : 's'}${r.rejected.length ? `; ${r.rejected.length} refused: ${r.rejected[0]}` : ''}.` : '')
    }
    sync()
    addEventListener('online', sync)
    addEventListener('offline', sync)
    return () => { removeEventListener('online', sync); removeEventListener('offline', sync) }
  }, [session])

  if (session === undefined) return <p className="p-6 text-muted-foreground">Loading…</p>
  if (!session) return <Login />
  if (recovery || session.user.user_metadata?.needs_password) return <SetPassword onDone={() => setRecovery(false)} />

  const here = (n: string) => (route.name === n || (n === 'home' && !['discover', 'money', 'settings', 'admin', 'room'].includes(route.name)) ? 'page' : undefined)
  return (
    <div className="mx-auto min-h-dvh max-w-md pb-24">
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-background px-4 py-2.5">
        <a href="#/" className="mr-auto font-heading text-xl font-bold tracking-[-0.03em] whitespace-nowrap text-ok-ink no-underline">Pune Pocket</a>
        {admin && <Button variant="ghost" size="sm" asChild><a href="#/admin">{t('Admin')}</a></Button>}
        <select aria-label={t('Language')} className="h-10 rounded-[var(--radius-input)] border bg-card px-2 text-sm" value={t.lang}
          onChange={(e) => { setLang(e.target.value as Lang); supabase.from('profiles').update({ language: e.target.value }).eq('id', session.user.id).then() }}>
          {LANGS.map(([l, n]) => <option key={l} value={l}>{n}</option>)}
        </select>
        <Button variant="ghost" size="sm" onClick={async () => { await caches?.delete(DATA_CACHE); supabase.auth.signOut() }}>{t('Sign out')}</Button>
      </header>
      <nav className="tabbar" aria-label="Main">
        <a href="#/" aria-current={here('home')}><HomeIcon aria-hidden />{t('Outings')}</a>
        <a href="#/discover" aria-current={here('discover')}><Compass aria-hidden />{t('Discover')}</a>
        <a href="#/money" aria-current={here('money')}><Wallet aria-hidden />{t('Money')}</a>
        <a href="#/settings" aria-current={here('settings')}><Cog aria-hidden />{t('Settings')}</a>
      </nav>
      {!online && <p role="status" className="bg-warn-soft px-4 py-2 text-sm text-warn-ink">{t("You're offline. Changes will sync when you're back online.")}</p>}
      {synced && <p role="status" className="bg-ok-soft px-4 py-2 text-sm text-ok-ink">{synced}</p>}
      <main className="flex flex-col gap-5 px-4 pt-5">
        {route.name === 'room' ? <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><RoomScreen id={route.id} userId={session.user.id} /></Suspense>
          : route.name === 'discover' ? <Suspense fallback={null}><Discover /></Suspense>
          : route.name === 'settings' ? <Suspense fallback={null}><Settings userId={session.user.id} /></Suspense>
          : route.name === 'money' ? <Suspense fallback={null}><Money userId={session.user.id} groupId={route.id} /></Suspense>
          : route.name === 'admin' ? <Suspense fallback={null}><Admin /></Suspense>
          : <Home userId={session.user.id} />}
      </main>
    </div>
  )
}
