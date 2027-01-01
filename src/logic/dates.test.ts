import { describe, expect, it } from 'vitest'
import { daysAgo, formatAgo, formatCalendarDate, formatDay } from './dates'

const NY = 'America/New_York'
const NOW = '2026-12-28T21:00:00.000Z' // Mon, Dec 28, 4 PM in New York

describe('formatDay', () => {
  it('shows weekday and date in the phone time zone, and the year only when it is another one', () => {
    expect(formatDay('2026-12-27T21:00:00.000Z', NOW, NY)).toBe('Sun, Dec 27')
    expect(formatDay('2026-12-28T03:00:00.000Z', NOW, NY)).toBe('Sun, Dec 27')
    expect(formatDay('2025-12-28T12:00:00.000Z', NOW, NY)).toBe('Sun, Dec 28, 2025')
  })
})

describe('daysAgo', () => {
  it('counts calendar days in the phone time zone, not 24-hour blocks', () => {
    expect(daysAgo('2026-12-28T05:30:00.000Z', NOW, NY)).toBe(0)
    expect(daysAgo('2026-12-28T04:30:00.000Z', NOW, NY)).toBe(1) // 11:30 PM the day before
  })

  it('is not thrown off by the clocks changing', () => {
    // Clocks went back on 2026-11-01, so these two midnights are 25 hours apart.
    expect(daysAgo('2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', NY)).toBe(1)
  })

  it('a time in the future (the phone clock was changed) counts as today', () => {
    expect(daysAgo('2027-01-05T00:00:00.000Z', NOW, NY)).toBe(0)
  })
})

describe('formatAgo', () => {
  it.each([
    [0, 'today'],
    [1, 'yesterday'],
    [2, '2 days ago'],
    [6, '6 days ago'],
    [7, '1 week ago'],
    [13, '1 week ago'],
    [21, '3 weeks ago'],
    [60, '8 weeks ago'],
    [61, '2 months ago'],
    [364, '11 months ago'],
    [365, '1 year ago'],
    [800, '2 years ago'],
  ])('%s days → %s', (days, text) => {
    expect(formatAgo(days)).toBe(text)
  })
})

describe('formatCalendarDate', () => {
  it('reads as precisely as the date is known', () => {
    expect(formatCalendarDate('2019')).toBe('2019')
    expect(formatCalendarDate('2019-08')).toBe('Aug 2019')
    expect(formatCalendarDate('2019-08-01')).toBe('Aug 1, 2019')
  })
})
