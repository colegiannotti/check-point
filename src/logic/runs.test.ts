import { describe, expect, it } from 'vitest'
import { addedAfterwards, endedOnProblem, latestRun, runEndDate, runProblem } from './runs'
import type { Playthrough } from './types'

const ADDED = '2026-12-30T12:00:00.000Z'
const run = (id: string, extra: Partial<Playthrough> = {}): Playthrough => ({
  id, createdAt: ADDED, updatedAt: ADDED, deletedAt: null, gameId: 'g', platform: null, label: '',
  startedAt: null, endedAt: null, endedOn: null, outcome: null, ...extra,
})
const ended = (id: string, endedOn: string | null, extra: Partial<Playthrough> = {}) => run(id, { outcome: 'finished', endedOn, ...extra })

describe('latestRun', () => {
  const latest = (...runs: Playthrough[]) => latestRun('g', runs)?.id ?? null
  it('is the one going on, else the one that ended last', () => {
    expect(latest(ended('a', '2026'), run('b'))).toBe('b')
    expect(latest(ended('a', '2019-08'), ended('b', '2019'), ended('c', '2018-12-31'))).toBe('a')
    expect(latest(ended('a', null, { endedAt: '2024-12-31T17:00:00.000Z' }), ended('b', '2024-12-13'))).toBe('a')
  })
  it('puts an unknown end first, and goes by when it was added for a tie', () => {
    expect(latest(ended('a', null), ended('b', '1997'))).toBe('b')
    expect(latest(ended('a', null, { createdAt: '2026-12-31T12:00:00.000Z' }), ended('b', null))).toBe('a')
  })
  it('skips deleted runs and other games', () => {
    expect(latest(ended('a', '2019', { deletedAt: ADDED }), ended('b', '2020', { gameId: 'other' }))).toBeNull()
  })
})

describe('addedAfterwards: a run I played before it was in the app', () => {
  it('has a rough or unknown end, or ended before it was added (my old tracker)', () => {
    expect(addedAfterwards(ended('a', '2019'))).toBe(true)
    expect(addedAfterwards(ended('a', null))).toBe(true)
    expect(addedAfterwards(ended('a', null, { startedAt: '2024-09-07T16:00:00.000Z', endedAt: '2024-10-22T16:00:00.000Z' }))).toBe(true)
  })
  it('is not one I ended here, or one still going', () => {
    expect(addedAfterwards(ended('a', null, { startedAt: ADDED, endedAt: '2027-01-05T12:00:00.000Z' }))).toBe(false)
    expect(addedAfterwards(ended('a', null, { startedAt: ADDED, endedAt: ADDED }))).toBe(false)
    expect(addedAfterwards(run('a', { startedAt: ADDED }))).toBe(false)
  })
})

describe('runEndDate', () => {
  it('is the day it ended, as precisely as known', () => {
    expect(runEndDate(ended('a', '2019-08'), 'UTC')).toBe('2019-08')
    expect(runEndDate(ended('a', null, { endedAt: '2026-10-05T02:00:00.000Z' }), 'America/New_York')).toBe('2026-10-04')
    expect(runEndDate(ended('a', null), 'UTC')).toBeNull()
  })
})

describe('runProblem: only the outcome says a run is over', () => {
  it('accepts an ended run with any or no end, and one going on with an unknown start', () => {
    for (const ok of [ended('a', '2019'), ended('a', null), ended('a', null, { endedAt: ADDED }), run('a')]) expect(runProblem(ok)).toBeNull()
  })
  it('refuses an end without an outcome, two ends, and a date that does not exist', () => {
    expect(runProblem(run('a', { endedAt: ADDED }))).toMatch(/outcome/)
    expect(runProblem(run('a', { endedOn: '2019' }))).toMatch(/outcome/)
    expect(runProblem(ended('a', '2019', { endedAt: ADDED }))).toMatch(/both/)
    expect(runProblem(ended('a', '2019-02-30'))).toMatch(/2019-02-30/)
  })
})

describe('endedOnProblem', () => {
  const problem = (endedOn: string, startedAt: string | null = null) => endedOnProblem(endedOn, startedAt, '2027-01-01T02:00:00.000Z', 'America/New_York')
  it('refuses a day that is still to come here, at any precision', () => {
    expect(problem('2026-12-31')).toBeNull()
    expect(problem('2026')).toBeNull()
    for (const ahead of ['2027', '2027-01', '2027-01-01']) expect(problem(ahead)).toBe('That end date is still to come.')
  })
  it('refuses an end before the start, where the start is known', () => {
    const start = '2024-11-20T17:00:00.000Z'
    for (const fine of ['2024', '2024-11', '2024-11-20', '2025']) expect(problem(fine, start)).toBeNull()
    for (const early of ['2023', '2024-10', '2024-11-19']) expect(problem(early, start)).toBe('That’s before you started it, on Nov 20, 2024.')
  })
})
