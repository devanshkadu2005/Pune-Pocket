// F16: let this phone receive the server's alerts (30 min, 15 min, leave now, late, SOS).
import { supabase } from './supabase'

const raw = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
const PUBLIC_KEY = raw?.includes('PASTE_') ? undefined : raw // the .env.example placeholder means not set

export const vapidKeyBytes = (b64url: string) =>
  Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4)), (c) => c.charCodeAt(0))

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!PUBLIC_KEY
/** iPhones only deliver web push to apps added to the home screen. */
export const needsHomeScreen = () => /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

export async function alertsOn() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.getRegistration()
  return !!(await reg?.pushManager.getSubscription())
}

export async function turnOnAlerts() {
  if (!pushSupported()) throw new Error('This browser cannot receive alerts.')
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this site in your browser settings.')
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(PUBLIC_KEY!) }))
  const { endpoint, keys } = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: endpoint!, keys: keys! }, { onConflict: 'endpoint' })
  if (error) throw new Error(error.message)
}
