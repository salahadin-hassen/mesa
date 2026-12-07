import { describe, expect, it } from 'vitest'
import { groupHours, openingLine, restaurantNow } from './format'
import type { Hours } from './types'

const hours: Hours[] = [
  { weekday: 0, is_closed: true, opens_at: null, closes_at: null },
  { weekday: 1, is_closed: false, opens_at: '17:00:00', closes_at: '22:00:00' },
  { weekday: 2, is_closed: false, opens_at: '17:00:00', closes_at: '22:00:00' },
  { weekday: 3, is_closed: false, opens_at: '17:00:00', closes_at: '22:00:00' },
  { weekday: 4, is_closed: false, opens_at: '12:00:00', closes_at: '23:00:00' },
  { weekday: 5, is_closed: false, opens_at: '12:00:00', closes_at: '23:00:00' },
  { weekday: 6, is_closed: false, opens_at: '12:00:00', closes_at: '21:30:00' },
]

describe('hours', () => {
  it('groups consecutive days with matching hours', () => {
    expect(groupHours(hours)).toEqual([
      { days: 'Monday', hours: 'Closed' },
      { days: 'Tue–Thu', hours: '5pm–10pm' },
      { days: 'Fri–Sat', hours: '12pm–11pm' },
      { days: 'Sunday', hours: '12pm–9:30pm' },
    ])
  })

  it('reads the clock in the restaurant time zone, not the visitor’s', () => {
    // 2026-12-08 15:00 UTC is Tuesday 10:00 in New York.
    expect(restaurantNow('America/New_York', new Date('2026-12-08T15:00:00Z'))).toEqual({ weekday: 1, hhmm: '10:00' })
  })

  it('describes when the restaurant opens next', () => {
    const r = { hours, timezone: 'America/New_York', is_open_now: false }
    expect(openingLine(r, new Date('2026-12-08T15:00:00Z'))).toBe('Opens today at 5pm')
    // Monday (closed) morning in New York -> opens Tuesday, which is "tomorrow".
    expect(openingLine(r, new Date('2026-12-07T15:00:00Z'))).toBe('Dining room opens tomorrow at 5pm')
    expect(openingLine({ ...r, is_open_now: true }, new Date('2026-12-08T23:00:00Z'))).toBe('Open now, until 10pm')
  })
})
