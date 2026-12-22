import { describe, expect, it } from 'vitest'
import { clockFields, endSessionPrompt, formatClock, parseClock, startSessionPrompt, stepClock, type StartSessionInput } from './clockPrompt'
import type { ClockReading, Game, Playthrough, Session } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })
/** A time on 2026-12-<d> at hh:mm UTC. */
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h, m)).toISOString()
const NOW = at(20, 12)

function game(id: string, title: string, extra: Partial<Game> = {}): Game {
  return {
    ...base(id), title, coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, ...extra,
  }
}
function playthrough(id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId, platform: null, label: '', startedAt: at(1, 0), endedAt: null, outcome: null, ...extra }
}
function session(id: string, startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session {
  return { ...base(id), playthroughId: 'p', startedAt, endedAt, autoClosed: false, stillPlayingAt: null, ...extra }
}
function reading(id: string, takenAt: string, inGameMinutes: number): ClockReading {
  return { ...base(id), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual' }
}
function input(parts: Partial<StartSessionInput> = {}): StartSessionInput {
  return {
    games: [game('g', 'Final Fantasy VII')], playthroughs: [playthrough('p', 'g')], sessions: [], entries: [],
    clockReadings: [], pinnedGameId: null, sessionMaxMinutes: 240, ...parts,
  }
}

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

describe('startSessionPrompt', () => {
  it('offers the current game with the P1.5 estimate: last reading + session time since', () => {
    const p = startSessionPrompt(
      input({ clockReadings: [reading('r', at(10, 12), 600)], sessions: [session('s', at(11, 18), at(11, 19, 30))] }),
      NOW,
    )
    expect(p).toEqual({
      kind: 'ready',
      game: { gameId: 'g', title: 'Final Fantasy VII', coverArtUrl: null },
      playthroughId: 'p',
      estimateMinutes: 690,
      latestReadingMinutes: 600,
      minutesSinceLatestReading: 90,
    })
  })

  it('starts at 0 with no reading and no sessions', () => {
    expect(startSessionPrompt(input(), NOW)).toMatchObject({
      kind: 'ready', estimateMinutes: 0, latestReadingMinutes: null, minutesSinceLatestReading: 0,
    })
  })

  it('counts a forgotten session only up to its auto-close time, not until now', () => {
    // Left open 5 days ago with a 4 h max: starting ends it at 4 h 10 min.
    const p = startSessionPrompt(
      input({ clockReadings: [reading('r', at(10, 12), 600)], sessions: [session('s', at(15, 12), null)] }),
      NOW,
    )
    expect(p).toMatchObject({ kind: 'ready', estimateMinutes: 850, minutesSinceLatestReading: 250 })
  })

  it('uses the open playthrough, not an older finished one', () => {
    const old = playthrough('old', 'g', { endedAt: at(5, 0), outcome: 'finished' })
    expect(startSessionPrompt(input({ playthroughs: [old, playthrough('p', 'g')] }), NOW)).toMatchObject({ playthroughId: 'p' })
  })

  it('says why it cannot start: no game, no open playthrough, or a session already open', () => {
    expect(startSessionPrompt(input({ games: [] }), NOW)).toEqual({ kind: 'unavailable', reason: 'noGame' })
    expect(startSessionPrompt(input({ playthroughs: [] }), NOW)).toEqual({ kind: 'unavailable', reason: 'noPlaythrough' })
    expect(startSessionPrompt(input({ sessions: [session('s', at(20, 11), null)] }), NOW)).toEqual({
      kind: 'unavailable', reason: 'sessionOpen',
    })
  })
})

describe('endSessionPrompt', () => {
  it('prefills the last reading + session time since, this session included, and fixes the end time at now', () => {
    const p = endSessionPrompt(
      input({ clockReadings: [reading('r', at(20, 11), 600)], sessions: [session('s', at(20, 11), null)] }),
      at(20, 11, 42),
    )
    expect(p).toEqual({
      kind: 'ready',
      game: { gameId: 'g', title: 'Final Fantasy VII', coverArtUrl: null },
      sessionId: 's',
      endsAt: at(20, 11, 42),
      sessionMinutes: 42,
      estimateMinutes: 642,
      latestReadingMinutes: 600,
      minutesSinceLatestReading: 42,
    })
  })

  it("names the open session's game, even when another game is pinned", () => {
    const p = endSessionPrompt(
      input({
        games: [game('g', 'Final Fantasy VII'), game('other', 'Nine Sols')],
        playthroughs: [playthrough('p', 'g'), playthrough('q', 'other')],
        sessions: [session('s', at(20, 11), null)],
        pinnedGameId: 'other',
      }),
      NOW,
    )
    expect(p).toMatchObject({ kind: 'ready', sessionId: 's', game: { title: 'Final Fantasy VII' } })
  })

  it('has nothing to end with no open session, or one past its auto-close time', () => {
    const none = { kind: 'unavailable', reason: 'noSession' }
    expect(endSessionPrompt(input({ sessions: [session('s', at(20, 10), at(20, 11))] }), NOW)).toEqual(none)
    expect(endSessionPrompt(input({ sessions: [session('s', at(19, 12), null)] }), NOW)).toEqual(none)
  })
})
