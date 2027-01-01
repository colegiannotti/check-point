import { describe, expect, it } from 'vitest'
import { quickActions, type QuickActionsInput } from './quickActions'
import type { Game, Playthrough, Session } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const MAX = 240 // 4 h; auto-close deadline = start + 4h10m
const NOW = '2026-12-01T12:00:00.000Z'

function playthrough(id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough {
  return {
    id,
    createdAt: T0,
    updatedAt: T0,
    deletedAt: null,
    gameId,
    platform: null,
    label: '',
    startedAt: T0,
    endedAt: null,
    endedOn: null, outcome: null,
    ...extra,
  }
}

function session(id: string, playthroughId: string, startedAt: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    createdAt: startedAt,
    updatedAt: startedAt,
    deletedAt: null,
    playthroughId,
    startedAt,
    endedAt: null,
    endState: 'known',
    stillPlayingAt: null,
    ...extra,
  }
}

function game(id: string, extra: Partial<Game> = {}): Game {
  return {
    id, createdAt: T0, updatedAt: T0, deletedAt: null, title: id, coverArtUrl: null, stage: 'playing', upNextPosition: null,
    releaseDate: null, dayOne: false, completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '',
    tier: null, loggingStyle: null, endless: false, platform: null, ...extra,
  }
}

function input(extra: Partial<QuickActionsInput> = {}): QuickActionsInput {
  return {
    currentGameId: 'g1',
    games: [game('g1'), game('g2')],
    loggingStyle: 'startEnd',
    playthroughs: [playthrough('p1', 'g1')],
    sessions: [],
    sessionMaxMinutes: MAX,
    ...extra,
  }
}

describe('quickActions: session button', () => {
  it('offers Start on the current game’s open playthrough when no session is open', () => {
    expect(quickActions(input(), NOW).session).toEqual({ kind: 'start', playthroughId: 'p1' })
  })

  it('offers End for the open session', () => {
    const sessions = [session('s1', 'p1', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's1' })
  })

  it('ignores ended and deleted sessions', () => {
    const sessions = [
      session('s1', 'p1', '2026-12-01T09:00:00.000Z', { endedAt: '2026-12-01T10:00:00.000Z' }),
      session('s2', 'p1', '2026-12-01T11:00:00.000Z', { deletedAt: '2026-12-01T11:30:00.000Z' }),
    ]
    expect(quickActions(input({ sessions }), NOW).session).toEqual({ kind: 'start', playthroughId: 'p1' })
  })

  it('treats a session past its auto-close deadline as closed (offers Start)', () => {
    // Started 7:50 → deadline 7:50 + 4h + 10m = 12:00 = NOW.
    const sessions = [session('s1', 'p1', '2026-12-01T07:50:00.000Z')]
    expect(quickActions(input({ sessions }), NOW).session).toEqual({ kind: 'start', playthroughId: 'p1' })
  })

  it('still offers End one minute before the auto-close deadline', () => {
    const sessions = [session('s1', 'p1', '2026-12-01T07:51:00.000Z')]
    expect(quickActions(input({ sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's1' })
  })

  it('uses the session max setting for the deadline', () => {
    // Max 60 → deadline 11:00 + 1h10m = 12:10, still open at 12:00; max 30 → 11:40, closed.
    const sessions = [session('s1', 'p1', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ sessions, sessionMaxMinutes: 60 }), NOW).session.kind).toBe('end')
    expect(quickActions(input({ sessions, sessionMaxMinutes: 30 }), NOW).session.kind).toBe('start')
  })

  it('offers End for a session on another game (pinned game differs)', () => {
    const playthroughs = [playthrough('p1', 'g1'), playthrough('p2', 'g2')]
    const sessions = [session('s2', 'p2', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ playthroughs, sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's2' })
  })

  it('offers End for an open session even with no current game', () => {
    const sessions = [session('s1', 'p1', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ currentGameId: null, sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's1' })
  })

  it('picks the latest started if several sessions are open', () => {
    const sessions = [
      session('s1', 'p1', '2026-12-01T10:00:00.000Z'),
      session('s2', 'p1', '2026-12-01T11:00:00.000Z'),
    ]
    expect(quickActions(input({ sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's2' })
  })

  it('is unavailable with no current game and no open session', () => {
    expect(quickActions(input({ currentGameId: null }), NOW).session).toEqual({ kind: 'unavailable', reason: 'noGame', style: 'startEnd' })
  })

  it('is unavailable when the current game has no open playthrough', () => {
    const playthroughs = [
      playthrough('p1', 'g1', { endedAt: '2026-12-01T05:00:00.000Z', outcome: 'finished' }),
      playthrough('p2', 'g1', { deletedAt: '2026-12-01T05:00:00.000Z' }),
      playthrough('p3', 'g2'),
    ]
    expect(quickActions(input({ playthroughs }), NOW).session).toEqual({
      kind: 'unavailable',
      reason: 'noPlaythrough',
      style: 'startEnd',
    })
  })
})

describe('quickActions: "Only when I stop"', () => {
  const checkpoint = { kind: 'checkpoint', playthroughId: 'p1' }

  it('offers Checkpoint instead of Start when the setting says so', () => {
    expect(quickActions(input({ loggingStyle: 'onStop' }), NOW).session).toEqual(checkpoint)
  })

  it("goes by the current game's own choice first", () => {
    const own = (loggingStyle: Game['loggingStyle']) => ({ games: [game('g1', { loggingStyle }), game('g2')] })
    expect(quickActions(input(own('onStop')), NOW).session).toEqual(checkpoint)
    expect(quickActions(input({ ...own('startEnd'), loggingStyle: 'onStop' }), NOW).session.kind).toBe('start')
  })

  it('a session still running can be ended first', () => {
    const sessions = [session('s1', 'p1', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ loggingStyle: 'onStop', sessions }), NOW).session).toEqual({ kind: 'end', sessionId: 's1' })
  })

  it('is unavailable for the same reasons as Start, and says which button it is', () => {
    expect(quickActions(input({ loggingStyle: 'onStop', currentGameId: null }), NOW).session).toEqual({
      kind: 'unavailable', reason: 'noGame', style: 'onStop',
    })
    expect(quickActions(input({ loggingStyle: 'onStop', playthroughs: [] }), NOW).session).toEqual({
      kind: 'unavailable', reason: 'noPlaythrough', style: 'onStop',
    })
  })
})

describe('quickActions: New Entry', () => {
  it('is enabled when a game is current', () => {
    expect(quickActions(input(), NOW).newEntry).toEqual({ enabled: true })
  })

  it('is disabled with no current game (saving needs one)', () => {
    expect(quickActions(input({ currentGameId: null }), NOW).newEntry).toEqual({ enabled: false, reason: 'noGame' })
  })
})

describe('quickActions: "Once a week"', () => {
  it('offers the check-in instead of Start, for the setting or the game', () => {
    expect(quickActions(input({ loggingStyle: 'weekly' }), NOW).session).toEqual({ kind: 'weekly' })
    expect(quickActions(input({ games: [game('g1', { loggingStyle: 'weekly' })] }), NOW).session).toEqual({ kind: 'weekly' })
  })

  it('a running session still ends the normal way', () => {
    const sessions = [session('s1', 'p1', '2026-12-01T11:00:00.000Z')]
    expect(quickActions(input({ loggingStyle: 'weekly', sessions }), NOW).session.kind).toBe('end')
  })
})
