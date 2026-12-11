import { describe, expect, it } from 'vitest'
import { allocate, billTotal, itemWeights, parseUpi, toCsv } from './money'

const sum = (o: Record<string, number>) => Math.round(Object.values(o).reduce((a, b) => a + b, 0) * 100) / 100

describe('splits', () => {
  it('equal split of ₹100 three ways adds up to the paisa', () => {
    const s = allocate(100, { a: 1, b: 1, c: 1 })
    expect(sum(s)).toBe(100)
    expect(Object.values(s).sort()).toEqual([33.33, 33.33, 33.34])
  })
  it('shares and percentages', () => {
    expect(allocate(300, { a: 2, b: 1 })).toEqual({ a: 200, b: 100 })
    expect(allocate(999, { a: 50, b: 30, c: 20 })).toEqual({ a: 499.5, b: 299.7, c: 199.8 })
  })
  it('bill items: tax and service fall in proportion to what each person ordered', () => {
    // Paneer 220 (a), Naan 40 shared a+b, tax 26 → a ordered 240, b 20
    const w = itemWeights([{ price: 220, users: ['a'] }, { price: 40, users: ['a', 'b'] }])
    expect(w).toEqual({ a: 240, b: 20 })
    const s = allocate(286, w)
    expect(s).toEqual({ a: 264, b: 22 })
  })
  it('ignores zero weights and empty bills', () => {
    expect(allocate(50, { a: 1, b: 0 })).toEqual({ a: 50 })
    expect(allocate(0, { a: 1 })).toEqual({})
    expect(allocate(50, {})).toEqual({})
  })
  it('bill total: the printed total wins, else items + tax', () => {
    expect(billTotal([['Paneer', 220], ['Naan', 40]], { 'cgst 2.5%': 6.5, total: 273 })).toBe(273)
    expect(billTotal([['Paneer', 220], ['Naan', 40]], { 'cgst 2.5%': 6.5, 'sgst 2.5%': 6.5, discount: 10 })).toBe(263)
  })
  it('csv quotes commas and quotes', () => {
    expect(toCsv([['Chai, bun', 'say "hi"']])).toBe('"Chai, bun","say ""hi"""')
  })
})

describe('UPI OCR misreads', () => {
  it('recovers a ₹ sign read as 3 or dropped, keeps real amounts and ignores transaction ids', () => {
    expect(parseUpi('Payment successful\nPaid to Shrutika Patil\n31,250.50\n\nUPI transaction ID 3141').amount).toBe(1250.5)
    expect(parseUpi('Paid to Ravi\n450.00\nUPI Ref 402817364512').amount).toBe(450)
    expect(parseUpi('Paid to Ravi\n%1,200\n').amount).toBe(1200)
    expect(parseUpi('Paid to Hostel mess\n12,500.00').amount).toBe(12500)
    expect(parseUpi('UPI Ref 402817364512').amount).toBe(null)
  })
})
