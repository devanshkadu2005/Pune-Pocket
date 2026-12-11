import { describe, expect, it } from 'vitest'
import { parseTalk } from './talk'
import { translate } from './i18n'

describe('talk-to-plan', () => {
  it('reads the plan example', () => {
    expect(parseTalk('cheap chill evening for 4, back by 9:30')).toEqual({ budget: 300, mood: 'chill', people: 4, backBy: '21:30' })
  })
  it('reads rupees, food rules, people in words and am times', () => {
    expect(parseTalk('Pure veg dinner under ₹450, three of us, home by 12:30 am'))
      .toEqual({ budget: 450, mood: 'food', food: 'veg', people: 3, backBy: '00:30' })
    expect(parseTalk('non-veg biryani 600 rs for 5 back by 10')).toEqual({ budget: 600, mood: 'food', food: 'any', people: 5, backBy: '22:00' })
    expect(parseTalk('jain food, back before 8.45 pm')).toMatchObject({ food: 'jain', backBy: '20:45' })
  })
  it('leaves unknown fields empty', () => {
    expect(parseTalk('hello')).toEqual({})
  })
})

describe('languages', () => {
  it('translates known strings and falls back to English', () => {
    expect(translate('hi', 'Discover')).not.toBe('Discover')
    expect(translate('mr', 'Settings')).not.toBe('Settings')
    expect(translate('hi', 'A sentence nobody translated')).toBe('A sentence nobody translated')
    expect(translate('en', 'Discover')).toBe('Discover')
  })
})
