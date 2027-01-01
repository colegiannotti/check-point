import { describe, expect, it } from 'vitest'
import { currentGameId, type CurrentGameInput } from './currentGame'
import type { ClockReading, Game, LifecycleStage, LogEntry, Playthrough, Session } from './types'

// Small builders: only the fields the rule reads matter; the rest are filler.
const T0 = '2026-12-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })

function game(id: string, stage: LifecycleStage, extra: Partial<Game> = {}): Game {
  return {
    ...base(id),
    title: id,
    coverArtUrl: null,
    stage,
    upNextPosition: null,
    releaseDate: null,
    dayOne: false,
    completionGoal: 'none',
    trophyProgressPercent: null,
    missableNotes: '',
    reviewText: '',
    tier: null,
    loggingStyle: null,
    endless: false,
    platform: null,
    ...extra,
  }
}

function playthrough(id: string, gameId: string, startedAt: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId, platform: null, label: '', startedAt, endedAt: null, endedOn: null, outcome: null, ...extra }
}

function session(id: string, playthroughId: string, startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session {
  return { ...base(id), playthroughId, startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra }
}

function entry(id: string, gameId: string, loggedAt: string, extra: Partial<LogEntry> = {}): LogEntry {
  return { ...base(id), gameId, playthroughId: null, sessionId: null, loggedAt, text: '', type: null, doneAt: null, ...extra }
}

function reading(id: string, playthroughId: string, takenAt: string, extra: Partial<ClockReading> = {}): ClockReading {
  return { ...base(id), playthroughId, sessionId: null, inGameMinutes: 60, takenAt, source: 'manual', ...extra }
}

function input(parts: Partial<CurrentGameInput>): CurrentGameInput {
  return { games: [], playthroughs: [], sessions: [], entries: [], clockReadings: [], pinnedGameId: null, ...parts }
}

const day = (d: number, h = 12) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`
const DELETED = { deletedAt: day(20) }

// Two playing games, A and B, each with a playthrough started on day 1.
const A = game('a', 'playing')
const B = game('b', 'playing')
const pA = playthrough('pa', 'a', day(1))
const pB = playthrough('pb', 'b', day(1))

describe('currentGameId: empty state', () => {
  it('is null with no games at all', () => {
    expect(currentGameId(input({}))).toBeNull()
  })

  it('is null when no game is playing and nothing is pinned', () => {
    const games = (['watchlist', 'backlog', 'upNext', 'finished', 'dropped'] as const).map((s) => game(s, s))
    expect(currentGameId(input({ games }))).toBeNull()
  })

  it('is null when the only playing game is deleted', () => {
    expect(currentGameId(input({ games: [game('a', 'playing', DELETED)] }))).toBeNull()
  })
})

describe('currentGameId: pin', () => {
  it('wins over a playing game with later activity', () => {
    const pinned = game('p', 'playing')
    const result = currentGameId(
      input({ games: [A, pinned], playthroughs: [pA], entries: [entry('e', 'a', day(9))], pinnedGameId: 'p' }),
    )
    expect(result).toBe('p')
  })

  it('can point at a game that is not playing (e.g. up next)', () => {
    const result = currentGameId(input({ games: [A, game('u', 'upNext')], playthroughs: [pA], pinnedGameId: 'u' }))
    expect(result).toBe('u')
  })

  it.each(['finished', 'dropped'] as const)('is ignored once the pinned game is %s', (stage) => {
    const result = currentGameId(input({ games: [A, game('p', stage)], playthroughs: [pA], pinnedGameId: 'p' }))
    expect(result).toBe('a')
  })

  it('is ignored when the pinned game is deleted', () => {
    const result = currentGameId(
      input({ games: [A, game('p', 'playing', DELETED)], playthroughs: [pA], pinnedGameId: 'p' }),
    )
    expect(result).toBe('a')
  })

  it('is ignored when it points at a game that does not exist', () => {
    expect(currentGameId(input({ games: [A], pinnedGameId: 'missing' }))).toBe('a')
  })

  it('stale pin with nothing playing gives the empty state', () => {
    expect(currentGameId(input({ games: [game('p', 'finished')], pinnedGameId: 'p' }))).toBeNull()
  })
})

describe('currentGameId: latest activity among playing games', () => {
  it('picks the only playing game, even with no activity', () => {
    expect(currentGameId(input({ games: [A, game('w', 'watchlist')] }))).toBe('a')
  })

  it('picks the game with the later log entry', () => {
    const entries = [entry('e1', 'a', day(5)), entry('e2', 'b', day(6))]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], entries }))).toBe('b')
  })

  it('counts an entry with no session (and no playthrough) as activity', () => {
    const sessions = [session('s', 'pa', day(5, 10), day(5, 12))]
    const entries = [entry('e', 'b', day(5, 13), { sessionId: null, playthroughId: null })]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], sessions, entries }))).toBe('b')
  })

  it('counts a session start, reached through its playthrough', () => {
    const sessions = [session('s', 'pb', day(7), null)]
    const entries = [entry('e', 'a', day(6))]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], sessions, entries }))).toBe('b')
  })

  it('counts a session end later than another game’s activity', () => {
    // A's session started before B's entry but ended after it.
    const sessions = [session('s', 'pa', day(5, 10), day(5, 14))]
    const entries = [entry('e', 'b', day(5, 12))]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], sessions, entries }))).toBe('a')
  })

  it('counts a clock reading with no session', () => {
    const clockReadings = [reading('r', 'pa', day(8))]
    const entries = [entry('e', 'b', day(7))]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], clockReadings, entries }))).toBe('a')
  })

  it('counts a playthrough start, so "Start playing" makes a game current right away', () => {
    const entries = [entry('e', 'a', day(5))]
    const fresh = playthrough('pb2', 'b', day(6))
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, fresh], entries }))).toBe('b')
  })

  it('ranks a playing game with no activity below one with any', () => {
    const games = [A, game('z', 'playing')]
    // 'a' sorts before 'z', so use activity on 'z' to prove activity beats id order.
    const playthroughs = [playthrough('pz', 'z', day(1))]
    expect(currentGameId(input({ games, playthroughs }))).toBe('z')
  })

  it('ignores activity on games that are not playing', () => {
    const done = game('f', 'finished')
    const entries = [entry('e1', 'a', day(5)), entry('e2', 'f', day(9))]
    expect(currentGameId(input({ games: [A, done], playthroughs: [pA], entries }))).toBe('a')
  })

  it('breaks a tie on the lowest game id', () => {
    const entries = [entry('e1', 'b', day(5)), entry('e2', 'a', day(5))]
    expect(currentGameId(input({ games: [B, A], playthroughs: [pA, pB], entries }))).toBe('a')
  })
})

describe('currentGameId: deleted records', () => {
  it('skips a deleted entry', () => {
    const entries = [entry('e1', 'a', day(5)), entry('e2', 'b', day(6), DELETED)]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], entries }))).toBe('a')
  })

  it('skips a deleted session and a deleted clock reading', () => {
    const sessions = [session('s', 'pb', day(7), day(8), DELETED)]
    const clockReadings = [reading('r', 'pb', day(9), DELETED)]
    const entries = [entry('e', 'a', day(6))]
    expect(
      currentGameId(input({ games: [A, B], playthroughs: [pA, pB], sessions, clockReadings, entries })),
    ).toBe('a')
  })

  it('skips sessions, readings and the start of a deleted playthrough', () => {
    const deadPB = playthrough('pb', 'b', day(9), DELETED)
    const sessions = [session('s', 'pb', day(9), day(10))]
    const clockReadings = [reading('r', 'pb', day(10))]
    const entries = [entry('e', 'a', day(6))]
    expect(
      currentGameId(input({ games: [A, B], playthroughs: [pA, deadPB], sessions, clockReadings, entries })),
    ).toBe('a')
  })

  it('still counts an entry whose session was deleted', () => {
    const sessions = [session('s', 'pb', day(5), day(5, 14), DELETED)]
    const entries = [entry('e1', 'a', day(6)), entry('e2', 'b', day(7), { sessionId: 's', playthroughId: 'pb' })]
    expect(currentGameId(input({ games: [A, B], playthroughs: [pA, pB], sessions, entries }))).toBe('b')
  })
})

describe('currentGameId: after a weekly check-in', () => {
  const weekly = (id: string, run: string, d: number, inGameMinutes: number) => reading(id, run, day(d), { inGameMinutes, source: 'weekly' })
  const games = [A, B]
  const playthroughs = [pA, pB]

  it('is the game played most that week, not the one with the lower id', () => {
    const clockReadings = [weekly('1', 'pa', 3, 100), weekly('2', 'pb', 3, 100), weekly('3', 'pa', 10, 130), weekly('4', 'pb', 10, 300)]
    expect(currentGameId(input({ games, playthroughs, clockReadings }))).toBe('b')
  })

  it("isn't changed by a starting point, which doesn't show I played", () => {
    const entries = [entry('e', 'b', day(5))]
    expect(currentGameId(input({ games, playthroughs, entries, clockReadings: [weekly('1', 'pa', 10, 5000)] }))).toBe('b')
  })
})
