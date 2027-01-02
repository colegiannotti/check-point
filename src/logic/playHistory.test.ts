import { describe, expect, it } from 'vitest'
import { playHistory, sessionDetail } from './playHistory'
import type { ClockReading, Game, LogEntry, Playthrough, Session } from './types'

/** 2027-01-<d> at hh:mm UTC. */
const at = (d: number, h = 12, m = 0) => new Date(Date.UTC(2027, 0, d, h, m)).toISOString()
const NOW = at(20, 20)
const base = (id: string) => ({ id, createdAt: at(1), updatedAt: at(1), deletedAt: null })
const game: Game = {
  ...base('g'), title: 'Silksong', coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null,
}
const run = (id = 'p', extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(id), gameId: 'g', platform: 'PS5', label: '', startedAt: at(1), endedAt: null, endedOn: null, outcome: null, ...extra,
})
const session = (id: string, startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session => ({
  ...base(id), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra,
})
const clock = (id: string, takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(id), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra,
})
const weekly = (id: string, d: number, minutes: number) => clock(id, at(d), minutes, { source: 'weekly' })
type Parts = { playthroughs?: Playthrough[]; sessions?: Session[]; clockReadings?: ClockReading[] }
const input = (parts: Parts) => ({ games: [game], playthroughs: [run()], sessions: [], clockReadings: [], ...parts })
const history = (parts: Parts) => playHistory('g', input(parts), NOW, 'UTC')!
const rows = (parts: Parts) => history(parts).groups.flatMap((g) => g.rows).map(({ label, text, clock: c }) => [label, text, c])

describe('the list', () => {
  const evening = session('s', at(6, 20, 5), at(6, 20, 47))
  const ofEvening = [
    clock('a', at(6, 20, 5), 533, { sessionId: 's', source: 'sessionStart' }),
    clock('b', at(6, 20, 47), 575, { sessionId: 's', source: 'sessionEnd' }),
  ]

  it('is newest first, with a session’s clock times inside it', () => {
    expect(rows({ sessions: [session('t', at(5), at(5, 13)), evening], clockReadings: [clock('c', at(8), 600), ...ofEvening] })).toEqual([
      ['Fri, Jan 8, 12:00 PM · Clock time', '+25m', '10:00'],
      ['Wed, Jan 6, 8:05 PM · Session', '42m', '8:53 → 9:35'],
      ['Tue, Jan 5, 12:00 PM · Session', '1h 0m', null],
    ])
  })

  it('a row opens the session or the clock time', () => {
    const [group] = history({ sessions: [evening], clockReadings: [clock('c', at(8), 600), ...ofEvening] }).groups
    expect(group.rows.map((r) => r.route)).toEqual([{ screen: 'editClock', readingId: 'c' }, { screen: 'session', sessionId: 's' }])
  })

  it('says when a session’s length isn’t known, or it’s running', () => {
    expect(rows({ sessions: [session('s', at(6), at(6, 16), { endState: 'untimed' }), session('t', at(20, 19), null)] }).map(([, text]) => text))
      .toEqual(['In progress', 'Untimed'])
  })

  it('a deleted session is gone and its clock times stand on their own', () => {
    expect(rows({ sessions: [{ ...evening, deletedAt: NOW }], clockReadings: ofEvening })).toEqual([
      ['Wed, Jan 6, 8:47 PM · Clock time', '+42m', '9:35'],
      ['Wed, Jan 6, 8:05 PM · Clock time', 'First clock time', '8:53'],
    ])
  })

  it('says it when a clock time is the same or lower', () => {
    expect(rows({ clockReadings: [clock('a', at(5), 60), clock('b', at(6), 60), clock('c', at(7), 30)] }).map(([, text]) => text))
      .toEqual(['Lower than the one before', 'No change', 'First clock time'])
  })
})

describe('weekly check-ins', () => {
  it('each say what the time since the check-in before came to', () => {
    const clockReadings = [weekly('a', 3, 505), clock('x', at(5), 520), weekly('b', 10, 635), weekly('c', 24, 945)]
    expect(playHistory('g', input({ clockReadings }), at(25), 'UTC')!.groups[0].rows.map(({ label, text }) => [label, text])).toEqual([
      ['Sun, Jan 24 · Weekly check-in', '5h 10m in 2 weeks'],
      ['Sun, Jan 10 · Weekly check-in', '2h 10m in a week'],
      ['Tue, Jan 5, 12:00 PM · Clock time', '+15m'],
      ['Sun, Jan 3 · Weekly check-in', 'Starting point'],
    ])
  })

  it('a short one says since when, and a new save where it began', () => {
    expect(rows({ clockReadings: [weekly('a', 8, 0), weekly('b', 10, 130)] })).toEqual([
      ['Sun, Jan 10 · Weekly check-in', '2h 10m since Fri, Jan 8', '2:10'],
      ['Fri, Jan 8 · New save', 'Starting point', '0:00'],
    ])
  })

  it('a clock that went down says so', () => {
    expect(rows({ clockReadings: [weekly('a', 3, 505), weekly('b', 10, 30)] })[0][1]).toBe('Lower than last time')
  })
})

describe('a game’s runs', () => {
  const old = run('o', { startedAt: null, outcome: 'finished', endedOn: '2019' })
  const hours = clock('h', at(15), 2520, { playthroughId: 'o' })

  it('hours I typed for an old run have no day', () => {
    expect(rows({ playthroughs: [old], clockReadings: [hours] })).toEqual([['Hours you typed', '42h 0m', null]])
  })

  it('are listed apart, the one going on first, with a heading only when there are more', () => {
    const both = history({ playthroughs: [old, run()], clockReadings: [hours, clock('c', at(8), 60)] })
    expect(both.groups.map((g) => [g.heading, g.rows.length])).toEqual([['Run 2 · PS5', 1], ['Run 1 · PS5', 1]])
    expect(both.recent.map((r) => r.clock)).toEqual(['1:00', null])
    expect(history({ clockReadings: [clock('c', at(8), 60)] }).groups[0].heading).toBeNull()
  })

  it('a clock time can be added to the latest run, but not to one from before the app', () => {
    expect(history({ playthroughs: [old, run()] }).addTo).toBe('p')
    expect(history({ playthroughs: [old] }).addTo).toBeNull()
    expect(history({ playthroughs: [] }).addTo).toBeNull()
  })

  it('the page shows the last three, and how many there are', () => {
    const h = history({ clockReadings: [1, 2, 3, 4].map((d) => clock(`c${d}`, at(d), d * 60)) })
    expect(h.recent.map((r) => r.clock)).toEqual(['4:00', '3:00', '2:00'])
    expect(h.count).toBe(4)
  })

  it('is null for a game that is gone', () => {
    expect(playHistory('x', input({}), NOW)).toBeNull()
  })
})

describe('sessionDetail', () => {
  const note = (id: string): LogEntry => ({
    ...base(id), gameId: 'g', playthroughId: 'p', sessionId: 's', loggedAt: at(6, 20, 10), text: 'hm', type: null, doneAt: null,
  })
  const s = session('s', at(6, 20, 5), at(6, 20, 47))
  const detail = (parts: Parts, entries: LogEntry[] = []) => sessionDetail('s', { ...input(parts), entries }, NOW, 'UTC')

  it('has its times, its length and its clock times', () => {
    const clockReadings = [clock('b', at(6, 20, 47), 575, { sessionId: 's', source: 'sessionEnd' }), clock('a', at(6, 20, 5), 533, { sessionId: 's', source: 'sessionStart' })]
    expect(detail({ sessions: [s], clockReadings })).toMatchObject({
      game: { title: 'Silksong' }, day: 'Wed, Jan 6', times: '8:05 PM to 8:47 PM', length: '42m',
      clockTimes: [{ readingId: 'a', label: 'At the start', clock: '8:53' }, { readingId: 'b', label: 'At the end', clock: '9:35' }],
    })
  })

  it('gives no end that is only a guess', () => {
    expect(detail({ sessions: [{ ...s, endState: 'untimed' }] })).toMatchObject({ times: 'Started 8:05 PM', length: 'Untimed' })
    expect(detail({ sessions: [{ ...s, endedAt: null }] })).toMatchObject({ times: 'Started 8:05 PM', length: 'In progress' })
  })

  it('says what deleting does: what stays, and what it takes off the playtime', () => {
    expect(detail({ sessions: [s] })!.deleting).toBe('Your playtime goes from 42m to 0m.')
    const clockReadings = [clock('a', at(6, 20, 47), 575, { sessionId: 's', source: 'sessionEnd' })]
    expect(detail({ sessions: [s], clockReadings }, [note('n'), note('m')])!.deleting).toBe('Its 2 notes and 1 clock time stay. Your playtime stays 9h 35m.')
  })

  it('is null for one that is gone', () => {
    expect(detail({})).toBeNull()
  })
})
