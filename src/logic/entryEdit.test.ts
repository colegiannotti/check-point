import { describe, expect, it } from 'vitest'
import { entryChanges, entrySessionOptions, sessionLabel } from './entryEdit'
import type { LogEntry, Playthrough, Session } from './types'

const T0 = '2026-12-01T00:00:00.000Z'
const base = { createdAt: T0, updatedAt: T0, deletedAt: null }

const entry = (extra: Partial<LogEntry> = {}): LogEntry => ({
  ...base,
  id: 'e',
  gameId: 'g1',
  playthroughId: 'p1',
  sessionId: 's1',
  loggedAt: T0,
  text: 'Beat the Scorpion',
  type: 'thought',
  doneAt: null,
  ...extra,
})

const playthrough = (id: string, gameId: string, extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base,
  id,
  gameId,
  platform: null,
  label: '',
  startedAt: T0,
  endedAt: null,
  endedOn: null, outcome: null,
  ...extra,
})

const session = (id: string, playthroughId: string, startedAt: string, extra: Partial<Session> = {}): Session => ({
  ...base,
  id,
  playthroughId,
  startedAt,
  endedAt: startedAt,
  endState: 'known',
  stillPlayingAt: null,
  ...extra,
})

describe('entrySessionOptions', () => {
  const playthroughs = [playthrough('p1', 'g1'), playthrough('p2', 'g1'), playthrough('other', 'g2')]

  it("lists the game's sessions from every run, newest first", () => {
    const sessions = [
      session('s1', 'p1', '2026-12-10T20:00:00.000Z'),
      session('s3', 'p2', '2026-12-12T20:00:00.000Z'),
      session('s2', 'p1', '2026-12-11T20:00:00.000Z'),
    ]
    expect(entrySessionOptions('g1', sessions, playthroughs).map((s) => s.id)).toEqual(['s3', 's2', 's1'])
  })

  it('breaks a start-time tie by lower id', () => {
    const at = '2026-12-10T20:00:00.000Z'
    const sessions = [session('b', 'p1', at), session('a', 'p1', at)]
    expect(entrySessionOptions('g1', sessions, playthroughs).map((s) => s.id)).toEqual(['a', 'b'])
  })

  it("leaves out other games' sessions, deleted sessions and sessions of a deleted run", () => {
    const at = '2026-12-10T20:00:00.000Z'
    const runs = [...playthroughs, playthrough('gone', 'g1', { deletedAt: T0 })]
    const sessions = [
      session('keep', 'p1', at),
      session('otherGame', 'other', at),
      session('deleted', 'p1', at, { deletedAt: T0 }),
      session('deletedRun', 'gone', at),
    ]
    expect(entrySessionOptions('g1', sessions, runs).map((s) => s.id)).toEqual(['keep'])
  })
})

describe('sessionLabel: a length nobody confirmed', () => {
  it('says so instead of showing the guess', () => {
    const now = '2026-12-21T22:50:00.000Z'
    const guessed = (endState: Session['endState']) =>
      sessionLabel(session('s', 'p1', '2026-12-20T20:30:00.000Z', { endedAt: '2026-12-21T00:40:00.000Z', endState }), now, 'UTC')
    expect(guessed('known')).toBe('Sun, Dec 20, 8:30 PM · 4h 10m')
    for (const state of ['unchecked', 'later', 'untimed'] as const) expect(guessed(state)).toBe('Sun, Dec 20, 8:30 PM · untimed')
  })
})

describe('sessionLabel', () => {
  const now = '2026-12-21T22:50:00.000Z'
  const timeZone = 'America/Kentucky/Louisville'

  it('shows the local start and the length', () => {
    const s = session('s', 'p1', '2026-12-21T01:30:00.000Z', { endedAt: '2026-12-21T02:50:00.000Z' })
    expect(sessionLabel(s, now, timeZone)).toBe('Sun, Dec 20, 8:30 PM · 1h 20m')
  })

  it('says "in progress" for an open session', () => {
    const s = session('s', 'p1', '2026-12-21T22:00:00.000Z', { endedAt: null })
    expect(sessionLabel(s, now, timeZone)).toBe('Mon, Dec 21, 5:00 PM · in progress')
  })

  it('adds the year when it is not the current local year', () => {
    const s = session('s', 'p1', '2025-12-20T01:30:00.000Z', { endedAt: '2025-12-20T02:00:00.000Z' })
    expect(sessionLabel(s, now, timeZone)).toBe('Fri, Dec 19, 2025, 8:30 PM · 30m')
    // Still Dec 31, 2025 in Kentucky, though it's already 2026 in UTC.
    const eve = session('s', 'p1', '2026-01-01T02:00:00.000Z', { endedAt: '2026-01-01T03:00:00.000Z' })
    expect(sessionLabel(eve, now, timeZone)).toBe('Wed, Dec 31, 2025, 9:00 PM · 1h 0m')
  })
})

describe('entryChanges', () => {
  const sessions = [session('s1', 'p1', T0), session('s2', 'p1', T0)]
  const same = { text: 'Beat the Scorpion', type: 'thought', sessionId: 's1' } as const

  it('is null when nothing changed, ignoring spaces at the ends', () => {
    expect(entryChanges(entry(), same, sessions)).toBeNull()
    expect(entryChanges(entry(), { ...same, text: ' Beat the Scorpion \n' }, sessions)).toBeNull()
  })

  it('holds only the fields that changed', () => {
    expect(entryChanges(entry(), { ...same, text: 'Aim for the tail ' }, sessions)).toEqual({ text: 'Aim for the tail' })
    expect(entryChanges(entry(), { ...same, type: null }, sessions)).toEqual({ type: null })
    expect(entryChanges(entry(), { ...same, sessionId: 's2' }, sessions)).toEqual({ sessionId: 's2' })
    expect(entryChanges(entry(), { ...same, sessionId: null }, sessions)).toEqual({ sessionId: null })
  })

  it('is null for blank text, whatever else changed', () => {
    expect(entryChanges(entry(), { text: '  ', type: null, sessionId: null }, sessions)).toBeNull()
  })

  it('counts "no session" as unchanged when the session was deleted', () => {
    const gone = [session('s1', 'p1', T0, { deletedAt: T0 })]
    expect(entryChanges(entry(), { ...same, sessionId: null }, gone)).toBeNull()
  })
})
