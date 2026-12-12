import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'
import { waitSeconds } from '@/lib/utils'

const back = () => location.origin + location.pathname   // the email link returns here, signed in

// F1 login. New accounts: name + email, a link by email, then a password (SetPassword). Returning: email + password.
export default function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState('')        // the address a link went to
  const [wait, setWait] = useState(0)         // seconds before another email may be sent

  useEffect(() => {
    if (wait <= 0) return
    const id = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(id)
  }, [wait])

  async function sendLink() {
    const { error } = mode === 'forgot'
      ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: back() })
      : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: back(), data: { name: name.trim(), needs_password: true } } })
    if (!error) { setSent(email); setWait(60); return }
    const s = waitSeconds(error.message)
    if (s) { setSent(email); setWait(s) }
    else if (/not authorized|rate limit/i.test(error.message)) setErr("We can't email that address right now. Use Continue with Google instead.")
    else setErr(error.message)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setErr(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message)
    } else await sendLink()
    setBusy(false)
  }

  const google = () =>
    supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href } })
      .then(({ error }) => error && setErr(`Google sign-in is not set up yet: ${error.message}`))

  const go = (m: typeof mode) => { setMode(m); setErr(''); setSent('') }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Pune Pocket</h1>
      <p className="text-muted-foreground">Plan the outing together, get back before curfew, split the bill.</p>
      <Card>
        {sent ? (
          <>
            <CardHeader>
              <CardTitle>Check your email</CardTitle>
              <CardDescription>
                We sent a link to <strong className="text-foreground">{sent}</strong>.
                {mode === 'forgot' ? ' Open it to choose a new password.' : ' Open it to set your password and finish signing up.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">Nothing there? Look in spam, or send it again.</p>
              {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
              <Button variant="outline" disabled={busy || wait > 0}
                onClick={async () => { setBusy(true); setErr(''); await sendLink(); setBusy(false) }}>
                {wait > 0 ? `Send again in ${wait}s` : 'Send again'}
              </Button>
              <Button variant="link" onClick={() => setSent('')}>Use a different email</Button>
            </CardContent>
          </>
        ) : (
          <>
            <CardHeader>
              <CardTitle>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Reset password'}</CardTitle>
              <CardDescription>
                {mode === 'in' ? 'Use the same account on every phone.'
                  : mode === 'up' ? "We'll email you a link. You choose your password after opening it."
                  : "We'll email you a link to choose a new password."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {mode !== 'forgot' && <Button variant="outline" onClick={google}>Continue with Google</Button>}
              <form onSubmit={submit} className="flex flex-col gap-3">
                {mode === 'up' && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="name">Your name</Label>
                    <Input id="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                  </div>
                )}
                <div className="grid gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </div>
                {mode === 'in' && (
                  <div className="grid gap-1.5">
                    <div className="flex items-baseline justify-between">
                      <Label htmlFor="pw">Password</Label>
                      <button type="button" className="text-sm text-ok-ink underline-offset-4 hover:underline" onClick={() => go('forgot')}>
                        Forgot password?
                      </button>
                    </div>
                    <Input id="pw" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
                  </div>
                )}
                {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
                <Button type="submit" disabled={busy}>
                  {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Email me a link' : 'Send reset link'}
                </Button>
              </form>
              <Button variant="link" onClick={() => go(mode === 'in' ? 'up' : 'in')}>
                {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
              </Button>
            </CardContent>
          </>
        )}
      </Card>
    </main>
  )
}

// Shown after the email link: new accounts (needs_password) and password resets choose a password, typed twice.
export function SetPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [again, setAgain] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pw !== again) { setErr("The two passwords don't match."); return }
    setBusy(true)
    setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw, data: { needs_password: false } })
    setBusy(false)
    if (error) setErr(error.message)
    else onDone()
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-bold">Pune Pocket</h1>
      <Card>
        <CardHeader>
          <CardTitle>Choose a password</CardTitle>
          <CardDescription>You're signed in. Pick the password you'll use next time.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-pw">Password</Label>
              <Input id="new-pw" type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-pw2">Type it again</Label>
              <Input id="new-pw2" type="password" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password"
                aria-invalid={again.length >= pw.length && again !== pw ? true : undefined} />
            </div>
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
