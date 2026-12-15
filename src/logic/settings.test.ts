import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, settingsProblems, withDefaults } from './settings'

describe('DEFAULT_SETTINGS', () => {
  it('is a 4-hour session max and no pin', () => {
    expect(DEFAULT_SETTINGS).toEqual({ sessionMaxMinutes: 240, pinnedGameId: null })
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
    expect(withDefaults({ sessionMaxMinutes: 90, pinnedGameId: 'g1' })).toEqual({
      sessionMaxMinutes: 90,
      pinnedGameId: 'g1',
    })
  })

  it('fills a field missing from an older record', () => {
    expect(withDefaults({ pinnedGameId: 'g1' })).toEqual({ sessionMaxMinutes: 240, pinnedGameId: 'g1' })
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
