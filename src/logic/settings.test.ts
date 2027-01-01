import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, loggingStyleOf, sessionMaxOptions, sessionMaxProblem, settingsProblems, withDefaults, usesWeekly } from './settings'
import type { LoggingStyle, Session } from './types'

describe('DEFAULT_SETTINGS', () => {
  it('is a 4-hour session max and no pin', () => {
    expect(DEFAULT_SETTINGS).toEqual({ sessionMaxMinutes: 240, pinnedGameId: null, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
  })

  it("can't be changed at runtime", () => {
    expect(Object.isFrozen(DEFAULT_SETTINGS)).toBe(true)
  })
})

describe('withDefaults', () => {
  it('gives the defaults when nothing is stored', () => {
    expect(withDefaults(undefined)).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps stored values', () => {
    expect(withDefaults({ sessionMaxMinutes: 90, pinnedGameId: 'g1', loggingStyle: 'onStop' })).toEqual({
      sessionMaxMinutes: 90,
      pinnedGameId: 'g1',
      loggingStyle: 'onStop',
      weeklyDay: 0,
      weeklyCheckedAt: null,
    })
  })

  it('fills a field missing from an older record', () => {
    expect(withDefaults({ pinnedGameId: 'g1' })).toEqual({ sessionMaxMinutes: 240, pinnedGameId: 'g1', loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
  })
})

describe('settingsProblems', () => {
  it('accepts valid values and empty changes', () => {
    expect(settingsProblems({ sessionMaxMinutes: 1 })).toEqual([])
    expect(settingsProblems({ sessionMaxMinutes: 600, pinnedGameId: null })).toEqual([])
    expect(settingsProblems({})).toEqual([])
  })

  it.each([0, -30, 90.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses a session max of %s', (max) => {
    expect(settingsProblems({ sessionMaxMinutes: max })).toHaveLength(1)
  })
})

describe('logging style', () => {
  it('refuses anything but the two styles', () => {
    expect(settingsProblems({ loggingStyle: 'onStop' })).toEqual([])
    expect(settingsProblems({ loggingStyle: 'never' as LoggingStyle })).toHaveLength(1)
  })

  it('a game follows the setting until it has a choice of its own', () => {
    expect(loggingStyleOf({ loggingStyle: null }, 'onStop')).toBe('onStop')
    expect(loggingStyleOf({ loggingStyle: null }, 'startEnd')).toBe('startEnd')
    expect(loggingStyleOf({ loggingStyle: 'startEnd' }, 'onStop')).toBe('startEnd')
    expect(loggingStyleOf({ loggingStyle: 'onStop' }, 'startEnd')).toBe('onStop')
  })
})

describe('sessionMaxOptions', () => {
  it('offers 1 to 12 hours', () => {
    const options = sessionMaxOptions(240)
    expect(options).toHaveLength(12)
    expect(options[0]).toEqual({ minutes: 60, label: '1 hour' })
    expect(options[3]).toEqual({ minutes: 240, label: '4 hours' })
    expect(options[11]).toEqual({ minutes: 720, label: '12 hours' })
  })

  it('also lists a saved limit that is none of those, in order', () => {
    const options = sessionMaxOptions(90)
    expect(options).toHaveLength(13)
    expect(options[1]).toEqual({ minutes: 90, label: '1h 30m' })
  })
})

describe('sessionMaxProblem', () => {
  const NOW = '2026-12-29T15:00:00.000Z'
  const session = (parts: Partial<Session>): Session => ({
    id: 's', createdAt: NOW, updatedAt: NOW, deletedAt: null, playthroughId: 'p',
    startedAt: '2026-12-29T12:00:00.000Z', endedAt: null, endState: 'known', stillPlayingAt: null, ...parts,
  })

  it('refuses a limit that would close the running session at once', () => {
    expect(sessionMaxProblem([session({})], 120, NOW)).toMatch(/End it first/)
  })

  it('allows one that only brings up "Are you still playing?"', () => {
    expect(sessionMaxProblem([session({})], 175, NOW)).toBeNull()
    expect(sessionMaxProblem([session({})], 170, NOW)).not.toBeNull() // 3h = limit + 10 min
  })

  it('counts from the last "Yes, still playing"', () => {
    expect(sessionMaxProblem([session({ stillPlayingAt: '2026-12-29T14:00:00.000Z' })], 120, NOW)).toBeNull()
  })

  it('ignores ended and deleted sessions', () => {
    expect(sessionMaxProblem([session({ endedAt: NOW }), session({ deletedAt: NOW })], 60, NOW)).toBeNull()
  })
})

describe('the weekly check-in', () => {
  it('starts on Sunday, with none done yet', () => {
    expect(withDefaults(undefined)).toMatchObject({ weeklyDay: 0, weeklyCheckedAt: null })
  })

  it('takes a day from 0 (Sunday) to 6, and a real time', () => {
    expect(settingsProblems({ loggingStyle: 'weekly', weeklyDay: 6, weeklyCheckedAt: '2027-01-03T12:00:00.000Z' })).toEqual([])
    for (const weeklyDay of [-1, 7, 1.5, Number.NaN]) expect(settingsProblems({ weeklyDay })).toHaveLength(1)
    expect(settingsProblems({ weeklyCheckedAt: 'x' })).toHaveLength(1)
  })
})

describe('usesWeekly: whether the day of the weekly check-in matters', () => {
  const own = (loggingStyle: LoggingStyle | null, deletedAt: string | null = null) => ({ loggingStyle, deletedAt })
  it('is so for the setting, or for one game with its own choice', () => {
    expect(usesWeekly('weekly', [])).toBe(true)
    expect(usesWeekly('startEnd', [own(null), own('weekly')])).toBe(true)
    expect(usesWeekly('startEnd', [own(null), own('onStop'), own('weekly', '2026-12-01T00:00:00.000Z')])).toBe(false)
  })
})
