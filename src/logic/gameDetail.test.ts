import { describe, expect, it } from 'vitest'
import { gameDetail, type GameDetailInput } from './gameDetail'
import type { ClockReading, Game, Playthrough, Session } from './types'

const at = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h)).toISOString()
const NOW = at(20)
const base = (id: string) => ({ id, createdAt: at(1), updatedAt: at(1), deletedAt: null })

const game = (extra: Partial<Game> = {}): Game => ({
  ...base('g'), title: 'Silksong', coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null, ...extra,
})
const run = (extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base('p'), gameId: 'g', platform: 'PS5', label: '', startedAt: at(1), endedAt: null, endedOn: null, outcome: null, ...extra,
})
const session = (startedAt: string, endedAt: string | null): Session => ({
  ...base(startedAt), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null,
})
const clock = (takenAt: string, inGameMinutes: number): ClockReading => ({
  ...base(takenAt), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual',
})
function detail(g: Game, extra: Partial<GameDetailInput> = {}) {
  const input: GameDetailInput = {
    games: [g], playthroughs: [run()], sessions: [], clockReadings: [], pinnedGameId: null, loggingStyle: 'startEnd', ...extra,
  }
  const found = gameDetail('g', input, NOW, 'UTC')
  if (found === null) throw new Error('no such game')
  return found
}

// An hour's session between two clock times three hours apart.
const played = { sessions: [session(at(18, 10), at(18, 11))], clockReadings: [clock(at(18, 9), 60), clock(at(19), 240)] }

describe('the header', () => {
  it('has the platform and the release date, as far as known', () => {
    expect(detail(game({ releaseDate: '2025-09-04' })).facts).toBe('PS5 · Sep 4, 2025')
    expect(detail(game(), { playthroughs: [] }).facts).toBe('')
  })

  it('is null for a game that was deleted or never existed', () => {
    const input = { games: [game({ deletedAt: NOW })], playthroughs: [], sessions: [], clockReadings: [], pinnedGameId: null, loggingStyle: 'startEnd' } as const
    expect(gameDetail('g', input, NOW)).toBeNull()
    expect(gameDetail('x', input, NOW)).toBeNull()
  })
})

describe('playtime', () => {
  it('comes with the sessions, when I last played, and the play no session covers', () => {
    expect(detail(game(), played)).toMatchObject({ totalMinutes: 240, sessionCount: 1, untimedCount: 0, untrackedMinutes: 120, lastPlayed: 'yesterday' })
  })

  it('leaves untracked play out when there is none, or less than a minute', () => {
    expect(detail(game()).untrackedMinutes).toBeNull()
    expect(detail(game(), { clockReadings: [clock(at(18), 60), clock(at(19), 60.4)] }).untrackedMinutes).toBeNull()
  })

  it("leaves it out for a game I don't log with a timer: nearly all its play would count", () => {
    for (const style of ['onStop', 'weekly'] as const) {
      expect(detail(game({ loggingStyle: style }), played).untrackedMinutes).toBeNull()
      expect(detail(game(), { ...played, loggingStyle: style }).untrackedMinutes).toBeNull()
      expect(detail(game({ loggingStyle: 'startEnd' }), { ...played, loggingStyle: style }).untrackedMinutes).toBe(120)
    }
  })
})

describe('a game that has ended', () => {
  const ended = run({ endedOn: '2019-08', startedAt: null, outcome: 'finished' })

  it('says when, as precisely as known, instead of when I last played', () => {
    const d = detail(game({ stage: 'finished' }), { ...played, playthroughs: [ended] })
    expect(d).toMatchObject({ stage: 'Finished', hasEnded: true, endedOn: 'Aug 2019', lastPlayed: null })
    expect(detail(game({ stage: 'finished' }), { playthroughs: [run({ endedAt: at(4), outcome: 'finished' })] }).endedOn).toBe('Dec 4, 2026')
    expect(detail(game({ stage: 'dropped' }), { playthroughs: [run({ outcome: 'dropped' })] }).endedOn).toBeNull()
  })

  it("has no pin and no way to log: they'd do nothing", () => {
    expect(detail(game({ stage: 'finished' }), { playthroughs: [ended] })).toMatchObject({ pinned: null, logging: null })
  })

  it('has no end once I play it again', () => {
    expect(detail(game(), { playthroughs: [ended, run({ id: 'p2' })] }).endedOn).toBeNull()
  })
})

it('has my tier and review', () => {
  expect(detail(game({ tier: 'A', reviewText: ' Lovely. ' }))).toMatchObject({ tier: 'A', review: 'Lovely.' })
  expect(detail(game())).toMatchObject({ tier: null, review: '' })
})

it('has how I log this game, and what Settings says', () => {
  expect(detail(game(), { loggingStyle: 'weekly' }).logging).toEqual({ choice: null, setting: 'weekly' })
  expect(detail(game({ loggingStyle: 'onStop' })).logging).toEqual({ choice: 'onStop', setting: 'startEnd' })
})

describe('what I can change', () => {
  it('has the moves that are allowed, the endless flag and the pin', () => {
    const d = detail(game({ stage: 'onBreak', endless: true }), { pinnedGameId: 'g' })
    expect(d).toMatchObject({ stage: 'On break', endless: true, pinned: true })
    expect(d.moves).toEqual([
      { to: 'playing', label: 'Playing', asks: false },
      { to: 'dropped', label: 'Retired', asks: false },
      { to: 'upNext', label: 'Up next', asks: false },
      { to: 'backlog', label: 'Backlog', asks: false },
    ])
    expect(detail(game()).pinned).toBe(false)
  })

  it('says when playing has to ask about the old save', () => {
    const d = detail(game({ stage: 'dropped' }), { playthroughs: [run({ endedAt: at(4), outcome: 'dropped' })] })
    expect(d.moves[0]).toEqual({ to: 'playing', label: 'Playing', asks: true })
  })
})
