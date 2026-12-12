import { describe, expect, it } from 'vitest'
import { alertTimes, countdown, leaveBy, lateMessage, metres, straggler, whatsappLink } from './guardian'
import { parseBill, parseUpi, settle, upiLink } from './money'
import { waitSeconds } from './utils'

describe('auth', () => {
  it('reads the wait from a rate-limit message', () => {
    expect(waitSeconds('For security purposes, you can only request this after 53 seconds.')).toBe(53)
    expect(waitSeconds('Email address is invalid')).toBe(0)
  })
})

describe('money', () => {
  it('parses bill lines', () => {
    const { items, extras } = parseBill('Paneer tikka 220.00\nNaan 40\nCGST 2.5% 15.00\nTotal 275.00\nThank you')
    expect(items).toEqual([['Paneer tikka', 220], ['Naan', 40]])
    expect(extras.total).toBe(275)
  })
  it('parses UPI screenshots', () => {
    expect(parseUpi('Paid to Shrutika Patil\n₹1,250.50\nPayment successful')).toEqual({ amount: 1250.5, payee: 'Shrutika Patil' })
    expect(parseUpi('nothing')).toEqual({ amount: null, payee: null })
  })
  it('settles balances to zero with few payments', () => {
    const bal = { a: 30, b: -10, c: -20, d: 0.1, e: -0.1 }
    const pays = settle(bal)
    const net: Record<string, number> = { ...bal }
    for (const p of pays) { net[p.from] += p.amount; net[p.to] -= p.amount }
    expect(Object.values(net).every((v) => Math.abs(v) < 1e-9)).toBe(true)
    expect(pays.length).toBeLessThanOrEqual(3)
  })
  it('builds a UPI link', () => {
    expect(upiLink('a@upi', 'A B', 120)).toBe('upi://pay?pa=a%40upi&pn=A%20B&am=120.00&cu=INR&tn=Pune%20Pocket')
  })
})

describe('guardian', () => {
  const curfew = new Date('2026-12-11T21:30:00')
  it('computes leave-by from return time; rain moves it earlier', () => {
    expect(leaveBy(curfew, 40).toTimeString().slice(0, 5)).toBe('20:35')
    expect(leaveBy(curfew, 40, 15, 10).toTimeString().slice(0, 5)).toBe('20:25')
  })
  it('formats the countdown', () => {
    const leave = new Date('2026-12-11T20:35:00')
    expect(countdown(new Date('2026-12-11T18:55:00'), leave)).toBe('Leave in 1 h 40 min')
    expect(countdown(new Date('2026-12-11T20:40:00'), leave)).toBe("You're 5 min late")
  })
  it('only schedules future alerts', () => {
    const leave = new Date('2026-12-11T20:35:00')
    expect(alertTimes(leave, new Date('2026-12-11T20:10:00')).length).toBe(3)
    expect(alertTimes(leave, new Date('2026-12-11T21:00:00')).length).toBe(0)
  })
  it('builds the WhatsApp message link', () => {
    expect(whatsappLink(lateMessage('Shruti', '9:50 PM'), '919999999999')).toMatch(/^https:\/\/wa\.me\/919999999999\?text=Hi%2C/)
  })
  it('flags friends far from the group', () => {
    const fc: [number, number] = [18.5196, 73.8412]
    expect(metres(fc, [18.5196, 73.8412])).toBe(0)
    const near: [number, number] = [18.5200, 73.8415]
    const far: [number, number] = [18.5232, 73.8412] // ~400 m north
    expect(straggler({ Shruti: near, Shubham: far }, fc)).toEqual(['Shubham'])
  })
})

it('settle stops on balances that do not add up to zero', () => {
  expect(settle({ a: 1 })).toEqual([])
  expect(settle({ a: 5, b: -3 })).toEqual([{ from: 'b', to: 'a', amount: 3 }])
})
