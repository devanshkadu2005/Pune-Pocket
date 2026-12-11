import { describe, expect, it } from 'vitest'
import { apiPlaces, curfewAfter, describeLeg, evening, fmtMin, marginBand, toMin } from './plan'

describe('planner helpers', () => {
  it('converts clock times both ways, including past midnight', () => {
    expect(toMin('21:30')).toBe(1290)
    expect(fmtMin(1290)).toBe('21:30')
    expect(fmtMin(1470)).toBe('00:30')
    expect(curfewAfter(toMin('18:00'), toMin('00:30'))).toBe(1470)
    expect(curfewAfter(toMin('18:00'), toMin('21:30'))).toBe(1290)
    expect([evening(toMin('00:30')), evening(toMin('21:30'))]).toEqual([1470, 1290])
  })

  it('sends only routable places, with their hours trimmed to HH:MM', () => {
    const out = apiPlaces(
      [{ id: 1, name: 'FC Road', lat: 18.52, lng: 73.84, tags: ['food'], price_min: 150 },
        { id: 2, name: 'No pin', lat: null, lng: null, tags: [], price_min: null }],
      [{ place_id: 1, weekday: 5, opens: '18:00:00', closes: '01:00:00' }, { place_id: 2, weekday: 5, opens: '10:00:00', closes: '20:00:00' }])
    expect(out).toEqual([{ id: 1, name: 'FC Road', lat: 18.52, lng: 73.84, tags: ['food'], price_min: 150,
      hours: [{ weekday: 5, opens: '18:00', closes: '01:00' }] }])
  })

  it('labels legs and safety margins', () => {
    expect(describeLeg({ from: 'home', to: 1, mode: 'ride', minutes: 30, km: 9, per_person: 60, mix: { bike: 0, auto: 2, cab: 0 } })).toBe('2 autos')
    expect(describeLeg({ from: 1, to: 2, mode: 'walk', minutes: 10, km: 0.8, per_person: 0 })).toBe('Walk')
    expect([marginBand(45), marginBand(20), marginBand(5)]).toEqual(['green', 'amber', 'red'])
  })
})
