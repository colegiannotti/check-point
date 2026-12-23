import { describe, expect, it } from 'vitest'
import { clockFields, formatClock, parseClock, stepClock } from './clockPrompt'

describe('formatClock and clockFields', () => {
  it('write hours and two-digit minutes, like the in-game clock', () => {
    expect(formatClock(1129)).toBe('18:49')
    expect(formatClock(65)).toBe('1:05')
    expect(formatClock(0)).toBe('0:00')
    expect(clockFields(1925)).toEqual({ hours: '32', minutes: '05' })
  })
})

describe('parseClock', () => {
  it('turns the two boxes into whole minutes', () => {
    expect(parseClock({ hours: '18', minutes: '49' })).toBe(1129)
    expect(parseClock({ hours: ' 1 ', minutes: '5' })).toBe(65)
    expect(parseClock({ hours: '120', minutes: '00' })).toBe(7200)
  })

  it('reads one empty box as 0, but not both', () => {
    expect(parseClock({ hours: '', minutes: '45' })).toBe(45)
    expect(parseClock({ hours: '3', minutes: '' })).toBe(180)
    expect(parseClock({ hours: '', minutes: ' ' })).toBeNull()
  })

  it('refuses minutes over 59 and anything that is not a plain whole number', () => {
    expect(parseClock({ hours: '1', minutes: '59' })).toBe(119)
    expect(parseClock({ hours: '1', minutes: '60' })).toBeNull()
    for (const bad of ['-1', '1.5', 'x', '1e3', '123456']) {
      expect(parseClock({ hours: bad, minutes: '00' })).toBeNull()
    }
  })
})

describe('stepClock', () => {
  it('moves by the step across the hour, and stops at 0', () => {
    expect(stepClock(59, 1)).toBe(60)
    expect(stepClock(60, -1)).toBe(59)
    expect(stepClock(0, -1)).toBe(0)
  })
})
