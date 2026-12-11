import { describe, expect, it } from 'vitest'
import { isOpen } from './hours'
import { move, parseRoute, roomLink, showDate } from './route'

describe('routes', () => {
  const id = '11111111-1111-1111-1111-111111111111'
  it('parses room links from WhatsApp', () => {
    expect(parseRoute(`#/room/${id}`)).toEqual({ name: 'room', id })
    expect(parseRoute(`#/room/${id.toUpperCase()}`)).toEqual({ name: 'room', id })
    expect(parseRoute('#/discover')).toEqual({ name: 'discover' })
    expect(parseRoute('#/settings')).toEqual({ name: 'settings' })
    expect(parseRoute('#/money')).toEqual({ name: 'money' })
    expect(parseRoute('#/money/not-a-uuid')).toEqual({ name: 'money' })
  })
  it('falls back to home on junk', () => {
    expect(parseRoute('#/room/not-a-uuid')).toEqual({ name: 'home' })
    expect(parseRoute('')).toEqual({ name: 'home' })
  })
  it('shows dates day-first for India', () => {
    expect(showDate('2026-12-14T13:00:00Z')).toMatch(/^14 Dec 2026/)
  })
  it('builds the share link', () => {
    expect(roomLink(id, 'https://pp.app')).toBe(`https://pp.app/#/room/${id}`)
  })
})

describe('ranking', () => {
  it('moves items and ignores moves off the ends', () => {
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(move(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })
})

describe('open now', () => {
  const fri = (h: number, m = 0) => new Date(2026, 11, 11, h, m) // Fri 11 Dec 2026
  it('is unknown without verified hours', () => expect(isOpen([], fri(12))).toBeNull())
  it('uses the right weekday', () => {
    const hrs = [{ weekday: 5, opens: '11:00', closes: '23:00' }]
    expect(isOpen(hrs, fri(10, 59))).toBe(false)
    expect(isOpen(hrs, fri(11))).toBe(true)
    expect(isOpen(hrs, fri(23))).toBe(false)
    expect(isOpen([{ weekday: 4, opens: '11:00', closes: '23:00' }], fri(12))).toBe(false)
  })
  it('handles places open past midnight', () => {
    const thuLate = [{ weekday: 4, opens: '18:00:00', closes: '01:30:00' }]
    expect(isOpen(thuLate, fri(1))).toBe(true)   // still Thursday's session
    expect(isOpen(thuLate, fri(2))).toBe(false)
  })
})
