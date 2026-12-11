import { describe, expect, it } from 'vitest'
import { arrivalAfter, groupCentre, metres, straggler, waNumber } from './guardian'
import { vapidKeyBytes } from './push'

describe('guardian helpers', () => {
  it('finds the group even when one person wanders off', () => {
    const fc: [number, number] = [18.5236, 73.841]
    const pos = { a: fc, b: [18.5238, 73.8412] as [number, number], c: [18.5237, 73.8411] as [number, number], far: [18.53, 73.85] as [number, number] }
    const centre = groupCentre(pos)!
    expect(metres(centre, fc)).toBeLessThan(50)
    expect(straggler(pos, centre)).toEqual(['far'])
    expect(groupCentre({})).toBeNull()
  })

  it('rounds the new arrival time up to 5 minutes, across midnight', () => {
    expect(arrivalAfter(new Date('2026-12-18T20:31:00'), 32)).toBe('21:05')
    expect(arrivalAfter(new Date('2026-12-18T20:30:00'), 30)).toBe('21:00')
    expect(arrivalAfter(new Date('2026-12-18T23:50:00'), 20)).toBe('00:10')
  })

  it('formats phone numbers for WhatsApp', () => {
    expect(waNumber('098220 12345')).toBe('919822012345')
    expect(waNumber('+91 98220-12345')).toBe('919822012345')
  })

  it('decodes the VAPID public key for the browser', () => {
    expect([...vapidKeyBytes('BA_-')]).toEqual([4, 15, 254])
  })
})
