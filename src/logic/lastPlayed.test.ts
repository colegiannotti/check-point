import { describe, expect, it } from 'vitest'
import { lastPlayedDaysAgo, type LastPlayedInput } from './lastPlayed'
import type { ClockReading, Playthrough, Session } from './types'

const at = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h)).toISOString()
const base = (id: string) => ({ id, createdAt: at(1), updatedAt: at(1), deletedAt: null })
const NOW = at(28)

const run = (id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base(id), gameId, platform: null, label: '', startedAt: at(1), endedAt: null, endedOn: null, outcome: null, ...extra,
})
const session = (startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session => ({
  ...base('s'), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra,
})
const reading = (takenAt: string, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base('r'), playthroughId: 'p', sessionId: null, inGameMinutes: 60, takenAt, source: 'manual', ...extra,
})
const days = (parts: Partial<LastPlayedInput>) =>
  lastPlayedDaysAgo('g', { playthroughs: [run('p', 'g')], sessions: [], clockReadings: [], ...parts }, NOW, 'UTC')

describe('lastPlayedDaysAgo', () => {
  it('is null when the game was never played', () => {
    expect(days({})).toBeNull()
  })

  it('goes by the end of the latest session', () => {
    expect(days({ sessions: [session(at(5), at(5, 14)), session(at(18, 23), at(19, 1), { id: 's2' })] })).toBe(9)
  })

  it('goes by a clock time when that is later: played without a session', () => {
    expect(days({ sessions: [session(at(5), at(5, 14))], clockReadings: [reading(at(20))] })).toBe(8)
  })

  it('skips the hours I typed for a game I played before adding it: that says nothing about when', () => {
    const past = run('p', 'g', { startedAt: null, endedOn: '2019', outcome: 'finished' })
    expect(days({ playthroughs: [past], clockReadings: [reading(at(20))] })).toBeNull()
  })

  it('is null while a session is running', () => {
    expect(days({ sessions: [session(at(5), null)] })).toBeNull()
  })

  it("goes by the start when a session's end is only a guess", () => {
    expect(days({ sessions: [session(at(10, 22), at(11, 3), { endState: 'untimed' })] })).toBe(18)
  })

  it("skips deleted records, a deleted run and other games", () => {
    expect(
      days({
        playthroughs: [run('p', 'g'), run('gone', 'g', { deletedAt: at(2) }), run('q', 'h')],
        sessions: [
          session(at(5), at(5, 14)),
          session(at(20), at(20, 14), { id: 's2', deletedAt: at(21) }),
          session(at(20), at(20, 14), { id: 's3', playthroughId: 'gone' }),
          session(at(20), null, { id: 's4', playthroughId: 'q' }),
        ],
        clockReadings: [reading(at(20), { deletedAt: at(21) })],
      }),
    ).toBe(23)
  })
})

describe('lastPlayedDaysAgo: weekly check-ins', () => {
  it("a starting point isn't playing; the next check-in is", () => {
    const first = reading(at(10), { source: 'weekly' })
    expect(days({ clockReadings: [first] })).toBeNull()
    expect(days({ clockReadings: [first, reading(at(17), { id: 'r2', source: 'weekly', inGameMinutes: 90 })] })).toBe(11)
  })
})
