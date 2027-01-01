import { describe, expect, it } from 'vitest'
import { formatPlaytime, homeDashboard, type HomeDashboardInput } from './homeDashboard'
import type { ClockReading, Game, LifecycleStage, LogEntry, Playthrough, Session } from './types'

// Small builders: only the fields the dashboard reads matter; the rest are filler.
const T0 = '2026-12-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })

/** A time on 2026-12-<d> at hh:mm UTC. */
const at = (d: number, h: number, m = 0) =>
  `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`
const NOW = at(20, 12)

function game(id: string, stage: LifecycleStage = 'playing', extra: Partial<Game> = {}): Game {
  return {
    ...base(id),
    title: `Title ${id}`,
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

function playthrough(id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId, platform: null, label: '', startedAt: at(1, 0), endedAt: null, endedOn: null, outcome: null, ...extra }
}

function session(id: string, playthroughId: string, startedAt: string, endedAt: string | null): Session {
  return { ...base(id), playthroughId, startedAt, endedAt, endState: 'known', stillPlayingAt: null }
}

function reading(id: string, playthroughId: string, takenAt: string, inGameMinutes: number): ClockReading {
  return { ...base(id), playthroughId, sessionId: null, inGameMinutes, takenAt, source: 'manual' }
}

function entry(id: string, gameId: string, loggedAt: string, extra: Partial<LogEntry> = {}): LogEntry {
  return { ...base(id), gameId, playthroughId: null, sessionId: null, loggedAt, text: `text ${id}`, type: null, doneAt: null, ...extra }
}

function input(parts: Partial<HomeDashboardInput>): HomeDashboardInput {
  return {
    games: [game('g')],
    playthroughs: [playthrough('p', 'g')],
    sessions: [],
    entries: [],
    clockReadings: [],
    pinnedGameId: null,
    ...parts,
  }
}

const dash = (parts: Partial<HomeDashboardInput>) => homeDashboard(input(parts), NOW, 'UTC')

describe('homeDashboard: which game', () => {
  it('is null when there is no current game (empty state)', () => {
    expect(dash({ games: [game('g', 'backlog')] })).toBeNull()
  })

  it('shows the current game: title, cover art and trophy %', () => {
    const d = dash({ games: [game('g', 'playing', { coverArtUrl: 'https://x/c.jpg', trophyProgressPercent: 18 })] })
    expect(d?.gameId).toBe('g')
    expect(d?.title).toBe('Title g')
    expect(d?.coverArtUrl).toBe('https://x/c.jpg')
    expect(d?.trophyProgressPercent).toBe(18)
  })

  it('follows the pin (same rule as currentGameId)', () => {
    const d = dash({ games: [game('a'), game('b', 'backlog')], pinnedGameId: 'b' })
    expect(d?.gameId).toBe('b')
  })

  it('keeps a null trophy % and cover as null so the screen can hide them', () => {
    const d = dash({})
    expect(d?.trophyProgressPercent).toBeNull()
    expect(d?.coverArtUrl).toBeNull()
  })
})

describe('homeDashboard: playtime', () => {
  it('uses the game playtime: latest reading + session time after it, and the session count', () => {
    const d = dash({
      sessions: [session('s1', 'p', at(10, 18), at(10, 20)), session('s2', 'p', at(12, 18), at(12, 19, 30))],
      clockReadings: [reading('r', 'p', at(11, 0), 600)],
    })
    expect(d?.totalMinutes).toBe(690)
    expect(d?.sessionCount).toBe(2)
  })

  it("doesn't count another game's sessions", () => {
    const d = dash({
      games: [game('g'), game('h', 'backlog')],
      playthroughs: [playthrough('p', 'g'), playthrough('q', 'h')],
      sessions: [session('s1', 'p', at(10, 18), at(10, 19)), session('s2', 'q', at(9, 18), at(9, 20))],
    })
    expect(d?.totalMinutes).toBe(60)
    expect(d?.sessionCount).toBe(1)
  })
})

describe('homeDashboard: weekly check-in', () => {
  it('shows what the last one came to', () => {
    const weekly = (id: string, d: number, minutes: number): ClockReading => ({ ...reading(id, 'p', at(d, 12), minutes), source: 'weekly' })
    expect(dash({ clockReadings: [weekly('a', 13, 505), weekly('b', 20, 635)] })).toMatchObject({
      totalMinutes: 635, week: { minutes: 130, span: 'last week' },
    })
    expect(dash({})?.week).toBeNull()
  })
})

describe('homeDashboard: notes', () => {
  it('puts the next step on top with its age, and dates the other notes', () => {
    const d = dash({
      entries: [
        entry('n', 'g', at(10, 9), { type: 'nextSessionNote' }),
        entry('t', 'g', at(19, 9), { type: 'thought' }),
        entry('other', 'h', at(19, 9)),
      ],
    })
    expect(d?.leftOff).toEqual({ id: 'n', text: 'text n', ago: '1 week ago' })
    expect(d?.recentNotes).toEqual([{ id: 't', text: 'text t', day: 'Sat, Dec 19' }])
    expect(d?.noteCount).toBe(2)
  })

  it('has nothing on top and no notes when the game has none', () => {
    expect(dash({})).toMatchObject({ leftOff: null, recentNotes: [], noteCount: 0 })
  })
})

describe('homeDashboard: last played', () => {
  const played = (d: number) => dash({ sessions: [session('s', 'p', at(d, 8), at(d, 9))] })?.lastPlayed

  it('shows after a week without playing', () => {
    expect(played(13)).toBe('1 week ago')
    expect(played(14)).toBeNull()
  })

  it('stays hidden for a game that was never played', () => {
    expect(dash({ entries: [entry('t', 'g', at(2, 0))] })?.lastPlayed).toBeNull()
  })
})

describe('formatPlaytime', () => {
  it.each([
    [0, '0m'],
    [45, '45m'],
    [59.4, '59m'],
    [59.6, '1h 0m'],
    [60, '1h 0m'],
    [505, '8h 25m'],
    [6000, '100h 0m'],
  ])('%s minutes → %s', (minutes, text) => {
    expect(formatPlaytime(minutes)).toBe(text)
  })

  it('shows a negative or non-finite number as 0m', () => {
    expect(formatPlaytime(-5)).toBe('0m')
    expect(formatPlaytime(Number.NaN)).toBe('0m')
  })
})

describe('homeDashboard: untimed sessions', () => {
  it('counts the ones missing from the playtime', () => {
    const untimed: Session = { ...session('s', 'p', at(2, 0), at(2, 4)), endState: 'untimed' }
    expect(dash({ sessions: [untimed] })).toMatchObject({ totalMinutes: 0, sessionCount: 1, untimedCount: 1 })
  })
})
