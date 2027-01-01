import { describe, expect, it } from 'vitest'
import { hoursText, parseHours, pastOutcomes } from './pastGame'

describe('hours', () => {
  it('reads whole and part hours, with a point or a comma', () => {
    expect(parseHours('42')).toEqual({ minutes: 2520 })
    expect(parseHours(' 42.5 ')).toEqual({ minutes: 2550 })
    expect(parseHours('0,25')).toEqual({ minutes: 15 })
    expect(parseHours('')).toEqual({ minutes: null })
  })
  it('refuses what is not a number of hours', () => {
    for (const bad of ['0', '0.001', '-3', '42:30', '4 2', '123456', 'forty']) expect(parseHours(bad), bad).toEqual({ problem: expect.stringMatching(/hours/i) })
  })
  it('shows a stored length so that reading it back gives the same minutes', () => {
    expect(hoursText(null)).toBe('')
    expect(hoursText(2520)).toBe('42')
    expect(hoursText(2550)).toBe('42.5')
    for (let minutes = 1; minutes < 400; minutes++) expect(parseHours(hoursText(minutes))).toEqual({ minutes })
  })
})

describe('pastOutcomes', () => {
  it('a game with no ending was only ever dropped, unless finished is what is stored', () => {
    expect(pastOutcomes(false)).toEqual(['finished', 'dropped'])
    expect(pastOutcomes(true)).toEqual(['dropped'])
    expect(pastOutcomes(true, 'dropped')).toEqual(['dropped'])
    expect(pastOutcomes(true, 'finished')).toEqual(['finished', 'dropped'])
  })
})
