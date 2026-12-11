import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase, type Room, type Tables } from '@/lib/supabase'

export const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none'

const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time

// F6 hostel profile + F1 create outing + my outings.
export default function Home({ userId }: { userId: string }) {
  const [profile, setProfile] = useState<Tables<'profiles'> | null>(null)
  const [hostels, setHostels] = useState<Tables<'hostels'>[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [title, setTitle] = useState('Friday outing')
  const [date, setDate] = useState(today())
  const [err, setErr] = useState('')
  const [groups, setGroups] = useState<{ id: string; name: string; members: number }[]>([])
  const [groupId, setGroupId] = useState('')

  useEffect(() => {
    supabase.from('profiles').select('*').eq('id', userId).single().then(({ data }) => setProfile(data))
    supabase.from('hostels').select('*').order('name').then(({ data }) => setHostels(data ?? []))
    supabase.from('rooms').select('*').order('outing_date', { ascending: false }).then(({ data }) => setRooms(data ?? []))
    supabase.rpc('my_groups', undefined, { get: true }).then(({ data }) => setGroups((data ?? []).map((g) => ({ id: g.id, name: g.name, members: Number(g.members) }))))
  }, [userId])

  const hostel = hostels.find((h) => h.id === profile?.hostel_id)

  async function saveProfile(patch: Partial<Tables<'profiles'>>) {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', userId).select().single()
    if (error) setErr(error.message)
    else setProfile(data)
  }

  async function createRoom(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    const { data: room, error } = await supabase.from('rooms')
      .insert({ title: title.trim() || 'Outing', outing_date: date, ...(groupId && { group_id: groupId }), ...(hostel && { curfew: hostel.curfew, hostel_id: hostel.id }) })
      .select().single()
    if (error) return setErr(error.message)
    const joined = await supabase.from('room_members').insert({ room_id: room.id, user_id: userId })
    if (joined.error) return setErr(joined.error.message)
    location.hash = `#/room/${room.id}`
  }

  return (
    <>
      <Card>
        <CardHeader><CardTitle>Hi{profile?.name ? `, ${profile.name}` : ''}</CardTitle></CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="pname">Name shown to friends</Label>
            <Input id="pname" defaultValue={profile?.name ?? ''} key={profile?.name}
              onBlur={(e) => e.target.value.trim() !== profile?.name && saveProfile({ name: e.target.value.trim() })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="hostel">Your hostel</Label>
            <select id="hostel" className={selectClass} value={profile?.hostel_id ?? ''}
              onChange={(e) => saveProfile({ hostel_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Choose…</option>
              {hostels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            {hostel && <p className="text-sm text-muted-foreground">Curfew {hostel.curfew.slice(0, 5)}. Have a late pass? Change it inside the outing.</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>New outing</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createRoom} className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="title">Name</Label>
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="date">Date</Label>
              <Input id="date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            {groups.length > 0 && (
              <div className="grid gap-1.5">
                <Label htmlFor="group">Friends</Label>
                <select id="group" className={selectClass} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  <option value="">New group (invite people with the link)</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>Same as “{g.name}” · {g.members} people, shared balances</option>)}
                </select>
              </div>
            )}
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <Button type="submit">Create and share</Button>
          </form>
        </CardContent>
      </Card>

      <section className="grid gap-2">
        <h2 className="font-semibold">Your outings</h2>
        {rooms.length === 0 && <p className="text-sm text-muted-foreground">None yet. Create one or open a friend's link.</p>}
        {rooms.map((r) => (
          <a key={r.id} href={`#/room/${r.id}`} className="flex items-center justify-between rounded-lg border p-3 hover:bg-muted">
            <span>{r.title} <span className="text-sm text-muted-foreground">· {r.outing_date}</span></span>
            <Badge variant="secondary">{r.status}</Badge>
          </a>
        ))}
      </section>
    </>
  )
}
