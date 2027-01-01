import { describe, expect, it } from 'vitest'
import {
  cleanEntryText,
  entrySessionId,
  openPlaythrough,
  planEntrySessionChange,
  planEntryTarget,
} from './logEntries'
import type { LogEntry, Playthrough, Session } from './types'

const MAX = 240 // the default 4 hours

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()

function playthrough(id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough {
  return {
    id,
    createdAt: at(1),
    updatedAt: at(1),
    deletedAt: null,
    gameId,
    platform: null,
    label: '',
    startedAt: at(1),
    endedAt: null,
    endedOn: null, outcome: null,
    ...extra,
  }
}

function session(id: string, playthroughId: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    createdAt: at(19),
    updatedAt: at(19),
    deletedAt: null,
    playthroughId,
    startedAt: at(19),
    endedAt: null,
    endState: 'known',
    stillPlayingAt: null,
    ...extra,
  }
}

function entry(extra: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'e',
    createdAt: at(20),
    updatedAt: at(20),
    deletedAt: null,
    gameId: 'ff7',
    playthroughId: 'p-ff7',
    sessionId: null,
    loggedAt: at(20),
    text: 'Cloud is weird',
    type: null,
  doneAt: null,
    ...extra,
  }
}

const ff7Run = playthrough('p-ff7', 'ff7')
const nineSolsRun = playthrough('p-ns', 'nine-sols')

describe('openPlaythrough', () => {
  it('returns the live, ongoing playthrough of that game', () => {
    expect(openPlaythrough('ff7', [nineSolsRun, ff7Run])).toBe(ff7Run)
  })

  it('skips ended and deleted playthroughs', () => {
    const unknownStart = playthrough('0', 'ff7', { startedAt: null })
    expect(openPlaythrough('ff7', [unknownStart])?.id).toBe('0')
    expect(openPlaythrough('ff7', [unknownStart, playthrough('1', 'ff7')])?.id).toBe('1')
    const ended = playthrough('a', 'ff7', { endedAt: at(5), outcome: 'finished' })
    const deleted = playthrough('b', 'ff7', { deletedAt: at(5) })
    expect(openPlaythrough('ff7', [ended, deleted])).toBeNull()
  })

  it('picks the latest started when several are open (lowest id on a tie)', () => {
    const older = playthrough('a', 'ff7', { startedAt: at(1) })
    const newer = playthrough('z', 'ff7', { startedAt: at(2) })
    expect(openPlaythrough('ff7', [older, newer])).toBe(newer)
    const twin = playthrough('b', 'ff7', { startedAt: at(2) })
    expect(openPlaythrough('ff7', [twin, newer])).toBe(twin)
  })
})

describe('planEntryTarget', () => {
  const base = { gameId: 'ff7', playthroughs: [ff7Run, nineSolsRun], now: at(20), maxMinutes: MAX }

  it('attaches to the open session and its playthrough', () => {
    const open = session('s', 'p-ff7')
    expect(planEntryTarget({ ...base, sessions: [open] })).toEqual({
      gameId: 'ff7',
      playthroughId: 'p-ff7',
      sessionId: 's',
    })
  })

  it('with no open session: the open playthrough, no session (never starts one)', () => {
    const ended = session('s', 'p-ff7', { endedAt: at(19, 30) })
    expect(planEntryTarget({ ...base, sessions: [ended] })).toEqual({
      gameId: 'ff7',
      playthroughId: 'p-ff7',
      sessionId: null,
    })
  })

  it('with no open playthrough either: just the game', () => {
    const finished = playthrough('p-ff7', 'ff7', { endedAt: at(5), outcome: 'finished' })
    expect(planEntryTarget({ ...base, playthroughs: [finished], sessions: [] })).toEqual({
      gameId: 'ff7',
      playthroughId: null,
      sessionId: null,
    })
  })

  it("ignores an open session on another game (e.g. another game is pinned)", () => {
    const other = session('s', 'p-ns')
    expect(planEntryTarget({ ...base, sessions: [other] })).toEqual({
      gameId: 'ff7',
      playthroughId: 'p-ff7',
      sessionId: null,
    })
  })

  it('treats a session past its auto-close deadline as closed', () => {
    const open = session('s', 'p-ff7') // deadline = 19:00 + 4h + 10 min = 23:10
    expect(planEntryTarget({ ...base, sessions: [open], now: at(23, 9) }).sessionId).toBe('s')
    expect(planEntryTarget({ ...base, sessions: [open], now: at(23, 10) }).sessionId).toBeNull()
  })

  it('skips deleted sessions and sessions whose playthrough is deleted', () => {
    const deleted = session('s', 'p-ff7', { deletedAt: at(19, 30) })
    expect(planEntryTarget({ ...base, sessions: [deleted] }).sessionId).toBeNull()
    const goneRun = playthrough('p-ff7', 'ff7', { deletedAt: at(19, 30) })
    const orphan = session('s2', 'p-ff7')
    expect(planEntryTarget({ ...base, playthroughs: [goneRun], sessions: [orphan] })).toEqual({
      gameId: 'ff7',
      playthroughId: null,
      sessionId: null,
    })
  })
})

describe('cleanEntryText', () => {
  it('trims both ends and keeps inner text as typed', () => {
    expect(cleanEntryText('  Boss at the  reactor.\n ')).toBe('Boss at the  reactor.')
  })

  it('refuses blank text', () => {
    expect(() => cleanEntryText('')).toThrow(/blank/)
    expect(() => cleanEntryText(' \n\t ')).toThrow(/blank/)
  })
})

describe('planEntrySessionChange', () => {
  const runs = [ff7Run, nineSolsRun, playthrough('p-ff7-ng', 'ff7')]

  it('null removes the session and keeps the playthrough', () => {
    const e = entry({ sessionId: 's' })
    expect(planEntrySessionChange(e, null, [session('s', 'p-ff7')], runs)).toEqual({
      playthroughId: 'p-ff7',
      sessionId: null,
    })
  })

  it("a session sets that session's playthrough too", () => {
    const e = entry({ playthroughId: null })
    const s = session('s', 'p-ff7-ng', { endedAt: at(21) })
    expect(planEntrySessionChange(e, 's', [s], runs)).toEqual({ playthroughId: 'p-ff7-ng', sessionId: 's' })
  })

  it('refuses a session from another game', () => {
    expect(() => planEntrySessionChange(entry(), 's', [session('s', 'p-ns')], runs)).toThrow(
      /belongs to game nine-sols/,
    )
  })

  it('refuses a missing or deleted session, or one whose playthrough is deleted', () => {
    expect(() => planEntrySessionChange(entry(), 'nope', [], runs)).toThrow(/doesn't exist/)
    const deleted = session('s', 'p-ff7', { deletedAt: at(20) })
    expect(() => planEntrySessionChange(entry(), 's', [deleted], runs)).toThrow(/doesn't exist/)
    const orphan = session('s', 'gone')
    expect(() => planEntrySessionChange(entry(), 's', [orphan], runs)).toThrow(/playthrough/)
  })
})

describe('entrySessionId', () => {
  it('returns the live session', () => {
    expect(entrySessionId(entry({ sessionId: 's' }), [session('s', 'p-ff7')])).toBe('s')
  })

  it('reads as no session when there is none, or it was deleted or is missing', () => {
    expect(entrySessionId(entry(), [session('s', 'p-ff7')])).toBeNull()
    const deleted = session('s', 'p-ff7', { deletedAt: at(21) })
    expect(entrySessionId(entry({ sessionId: 's' }), [deleted])).toBeNull()
    expect(entrySessionId(entry({ sessionId: 's' }), [])).toBeNull()
  })
})

describe('planEntryTarget for a note started earlier (drafts)', () => {
  const target = (sessions: Session[], startedAt: string) =>
    planEntryTarget({ gameId: 'ff7', playthroughs: [ff7Run, nineSolsRun], sessions, now: startedAt, maxMinutes: MAX }).sessionId

  it('attaches to the session that was running then, though it has ended since', () => {
    const last = session('last', 'p-ff7', { startedAt: at(19), endedAt: at(21) })
    const open = session('open', 'p-ff7', { startedAt: at(30) })
    expect(target([open, last], at(20))).toBe('last')
    expect(target([last], at(21))).toBeNull() // ended by then
    expect(target([last], at(22))).toBeNull()
  })

  it('not to a session that started after the note', () => {
    expect(target([session('later', 'p-ff7', { startedAt: at(21) })], at(20))).toBeNull()
  })

  it("not to another game's or a deleted session", () => {
    const other = session('other', 'p-ns', { startedAt: at(19), endedAt: at(21) })
    const deleted = session('deleted', 'p-ff7', { startedAt: at(19), endedAt: at(21), deletedAt: at(22) })
    expect(target([other, deleted], at(20))).toBeNull()
  })
})
