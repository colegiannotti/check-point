import { describe, expect, it } from 'vitest'
import type { CurrentGameInput } from './currentGame'
import { formatTimeOfDay, liveSession, msToNextMinute, type LiveSessionInput } from './liveSession'
import type { ClockReading, Game, Playthrough, Session } from './types'

const base = (id: string) => ({ id, createdAt: at(0), updatedAt: at(0), deletedAt: null })
/** 2026-12-20 at hh:mm:ss UTC. */
function at(h: number, m = 0, s = 0) {
  return new Date(Date.UTC(2026, 11, 20, h, m, s)).toISOString()
}
const game = (id: string, title: string): Game => ({
  ...base(id), title, coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
})
const playthrough = (id: string, gameId: string): Playthrough => ({
  ...base(id), gameId, platform: null, label: '', startedAt: at(0), endedAt: null, endedOn: null, outcome: null,
})
const session = (startedAt: string, endedAt: string | null = null): Session => ({
  ...base('s'), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null,
})
const reading: ClockReading = {
  ...base('r'), playthroughId: 'p', sessionId: null, inGameMinutes: 600, takenAt: at(11), source: 'manual',
}
const input = (parts: Partial<LiveSessionInput & CurrentGameInput> = {}): LiveSessionInput => ({
  games: [game('g', 'Final Fantasy VII'), game('other', 'Nine Sols')],
  playthroughs: [playthrough('p', 'g'), playthrough('q', 'other')],
  sessions: [session(at(11))], entries: [], clockReadings: [reading], pinnedGameId: null, sessionMaxMinutes: 240,
  ...parts,
})

describe('liveSession', () => {
  it('gives whole minutes played (rounded down) and the estimated in-game clock', () => {
    expect(liveSession(input(), at(11, 42, 20))).toEqual({ otherGameTitle: null, elapsedMinutes: 42, estimateMinutes: 642 })
    // The estimate rounds like Home's playtime and the stop screen's estimate, so the three agree.
    expect(liveSession(input(), at(11, 42, 50))).toMatchObject({ elapsedMinutes: 42, estimateMinutes: 643 })
  })

  it('gives no estimated clock after an untimed session', () => {
    const untimed: Session = { ...session(at(11, 5), at(11, 10)), id: 'u', endState: 'untimed' }
    expect(liveSession(input({ sessions: [untimed, session(at(11, 30))] }), at(11, 42))).toMatchObject({ elapsedMinutes: 12, estimateMinutes: null })
  })

  it('names the game only when it is not the one Home shows', () => {
    expect(liveSession(input({ pinnedGameId: 'other' }), at(11, 5))).toMatchObject({ otherGameTitle: 'Final Fantasy VII' })
  })

  it('is null with no open session, and once the auto-close time has passed', () => {
    expect(liveSession(input({ sessions: [session(at(10), at(11))] }), at(12))).toBeNull()
    expect(liveSession(input(), at(15, 9))).not.toBeNull()
    expect(liveSession(input(), at(15, 10))).toBeNull()
  })
})

describe('msToNextMinute', () => {
  it('waits until the next whole minute since the start', () => {
    expect(msToNextMinute(at(11, 0, 20), at(11, 5, 30))).toBe(50_000)
    expect(msToNextMinute(at(11), at(11, 5))).toBe(60_000)
  })

  it('stays between 0 and a minute when the clock is before the start', () => {
    expect(msToNextMinute(at(11, 0, 10), at(11))).toBe(10_000)
  })
})

describe('formatTimeOfDay', () => {
  it('writes the local time with a plain space before AM/PM', () => {
    expect(formatTimeOfDay(at(21, 5), 'UTC')).toBe('9:05 PM')
  })
})
