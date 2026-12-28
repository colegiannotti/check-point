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
const DELETED = { deletedAt: at(19, 0) }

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
    ...extra,
  }
}

function playthrough(id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId, platform: null, label: '', startedAt: at(1, 0), endedAt: null, outcome: null, ...extra }
}

function session(id: string, playthroughId: string, startedAt: string, endedAt: string | null): Session {
  return { ...base(id), playthroughId, startedAt, endedAt, endState: 'known', stillPlayingAt: null }
}

function reading(id: string, playthroughId: string, takenAt: string, inGameMinutes: number): ClockReading {
  return { ...base(id), playthroughId, sessionId: null, inGameMinutes, takenAt, source: 'manual' }
}

function entry(id: string, gameId: string, loggedAt: string, extra: Partial<LogEntry> = {}): LogEntry {
  return { ...base(id), gameId, playthroughId: null, sessionId: null, loggedAt, text: `text ${id}`, type: null, ...extra }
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

const dash = (parts: Partial<HomeDashboardInput>) => homeDashboard(input(parts), NOW)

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

describe('homeDashboard: entries', () => {
  it('has no entry and no note when the game has none', () => {
    const d = dash({})
    expect(d?.latestEntry).toBeNull()
    expect(d?.nextSessionNote).toBeNull()
  })

  it('shows the newest entry of the current game only', () => {
    const d = dash({
      games: [game('g'), game('h', 'backlog')],
      entries: [entry('e1', 'g', at(10, 0)), entry('e2', 'g', at(11, 0)), entry('e3', 'h', at(12, 0))],
    })
    expect(d?.latestEntry?.id).toBe('e2')
  })

  it('skips deleted entries', () => {
    const d = dash({ entries: [entry('e1', 'g', at(10, 0)), entry('e2', 'g', at(11, 0), DELETED)] })
    expect(d?.latestEntry?.id).toBe('e1')
  })

  it('shows the latest next-session note, even when a newer thought exists', () => {
    const d = dash({
      entries: [
        entry('n1', 'g', at(9, 0), { type: 'nextSessionNote' }),
        entry('n2', 'g', at(10, 0), { type: 'nextSessionNote' }),
        entry('t', 'g', at(11, 0), { type: 'thought' }),
      ],
    })
    expect(d?.nextSessionNote?.id).toBe('n2')
    expect(d?.latestEntry?.id).toBe('t')
  })

  it('shows the newest entry once: if it is the next-session note, latest entry is the newest other one', () => {
    const d = dash({
      entries: [entry('t', 'g', at(10, 0)), entry('n', 'g', at(11, 0), { type: 'nextSessionNote' })],
    })
    expect(d?.nextSessionNote?.id).toBe('n')
    expect(d?.latestEntry?.id).toBe('t')
  })

  it('has no latest entry when the only entry is the next-session note', () => {
    const d = dash({ entries: [entry('n', 'g', at(11, 0), { type: 'nextSessionNote' })] })
    expect(d?.nextSessionNote?.id).toBe('n')
    expect(d?.latestEntry).toBeNull()
  })

  it('skips a deleted next-session note', () => {
    const d = dash({
      entries: [
        entry('n1', 'g', at(9, 0), { type: 'nextSessionNote' }),
        entry('n2', 'g', at(10, 0), { type: 'nextSessionNote', ...DELETED }),
      ],
    })
    expect(d?.nextSessionNote?.id).toBe('n1')
  })

  it('breaks a loggedAt tie by the lower id so the answer never flips', () => {
    const d = dash({ entries: [entry('e2', 'g', at(10, 0)), entry('e1', 'g', at(10, 0))] })
    expect(d?.latestEntry?.id).toBe('e1')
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
