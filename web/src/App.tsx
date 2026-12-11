import { Button } from '@/components/ui/button'

// App shell only. Screens arrive in Phase 2 (rooms, preferences, voting).
export default function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-6">
      <h1 className="text-2xl font-bold">Pune Pocket</h1>
      <p className="text-muted-foreground">Plan the outing together, get back before curfew, split the bill.</p>
      <Button size="lg" disabled>New outing (Phase 2)</Button>
    </main>
  )
}
