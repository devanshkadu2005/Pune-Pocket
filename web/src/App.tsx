import { lazy, Suspense, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useRoute } from '@/lib/route'
import Login from '@/screens/Login'
import Home from '@/screens/Home'
const RoomScreen = lazy(() => import('@/screens/Room')) // map + planner load only when an outing is opened
import Discover from '@/screens/Discover'
const Settings = lazy(() => import('@/screens/Settings'))
const Money = lazy(() => import('@/screens/Money'))

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const route = useRoute()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="p-6 text-muted-foreground">Loading…</p>
  if (!session) return <Login />

  return (
    <div className="mx-auto min-h-dvh max-w-md">
      <nav className="flex items-center gap-1 border-b px-4 py-2">
        <a href="#/" className="mr-auto font-bold">Pune Pocket</a>
        <Button variant="ghost" size="sm" asChild><a href="#/discover">Discover</a></Button>
        <Button variant="ghost" size="sm" asChild><a href="#/money">Money</a></Button>
        <Button variant="ghost" size="sm" asChild><a href="#/settings">Settings</a></Button>
        <Button variant="ghost" size="sm" onClick={() => supabase.auth.signOut()}>Sign out</Button>
      </nav>
      <main className="flex flex-col gap-4 p-4">
        {route.name === 'room' ? <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}><RoomScreen id={route.id} userId={session.user.id} /></Suspense>
          : route.name === 'discover' ? <Discover />
          : route.name === 'settings' ? <Suspense fallback={null}><Settings userId={session.user.id} /></Suspense>
          : route.name === 'money' ? <Suspense fallback={null}><Money userId={session.user.id} groupId={route.id} /></Suspense>
          : <Home userId={session.user.id} />}
      </main>
    </div>
  )
}
