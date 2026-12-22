import { describe, expect, it } from 'vitest'
import {
  localInputValue,
  msToNextSessionCheck,
  parseReviewEnd,
  sessionPrompt,
  type SessionPromptInput,
} from './sessionPrompt'
import type { ClockReading, Game, Playthrough, Session } from './types'

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0, ss = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm, ss)).toISOString()
const base = (id: string) => ({ id, createdAt: at(0), updatedAt: at(0), deletedAt: null })

const game = (id: string, title: string): Game => ({
  ...base(id), title, coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null,
})
const run = (id: string, gameId: string): Playthrough => ({
  ...base(id), gameId, platform: null, label: '', startedAt: at(0), endedAt: null, outcome: null,
})
const session = (id: string, startedAt: string, extra: Partial<Session> = {}): Session => ({
  ...base(id), playthroughId: 'p1', startedAt, endedAt: null, autoClosed: false, stillPlayingAt: null, ...extra,
})
const reading = (inGameMinutes: number, takenAt: string): ClockReading => ({
  ...base(`r${takenAt}`), playthroughId: 'p1', sessionId: null, inGameMinutes, takenAt, source: 'manual',
})
const input = (sessions: Session[], clockReadings: ClockReading[] = []): SessionPromptInput => ({
  games: [game('g1', 'Final Fantasy VII'), game('g2', 'Nine Sols')],
  playthroughs: [run('p1', 'g1'), run('p2', 'g2')],
  sessions,
  clockReadings,
  sessionMaxMinutes: 240,
})

describe('sessionPrompt', () => {
  it('is null with nothing open or auto-closed', () => {
    expect(sessionPrompt(input([]), at(20))).toBeNull()
    expect(sessionPrompt(input([session('a', at(10), { endedAt: at(11) })]), at(20))).toBeNull()
  })

  it('asks "still playing?" from exactly the max until the auto-close time', () => {
    const data = input([session('a', at(19))])
    expect(sessionPrompt(data, at(22, 59))).toBeNull()
    expect(sessionPrompt(data, at(23))).toEqual({
      kind: 'stillPlaying',
      sessionId: 'a',
      game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
      sessionMinutes: 240,
      closesAt: at(23, 10),
    })
    expect(sessionPrompt(data, at(23, 9))?.kind).toBe('stillPlaying')
    // From here the app closes it; there's nothing left to answer.
    expect(sessionPrompt(data, at(23, 10))).toBeNull()
  })

  it('after a Yes, asks again one max later', () => {
    const data = input([session('a', at(19), { stillPlayingAt: at(23, 5) })])
    expect(sessionPrompt(data, at(23, 6))).toBeNull()
    expect(sessionPrompt(data, at(27, 5))).toMatchObject({ kind: 'stillPlaying', closesAt: at(27, 15) })
  })

  it('asks to check an auto-closed session, with its last clock time', () => {
    const closed = session('a', at(19), { endedAt: at(23, 10), autoClosed: true })
    expect(sessionPrompt(input([closed], [reading(100, at(12)), reading(130, at(19))]), at(33))).toEqual({
      kind: 'review',
      sessionId: 'a',
      game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
      startedAt: at(19),
      endedAt: at(23, 10),
      latestReadingMinutes: 130,
    })
  })

  it('has no last clock time without readings', () => {
    const closed = session('a', at(19), { endedAt: at(23, 10), autoClosed: true })
    expect(sessionPrompt(input([closed]), at(33))).toMatchObject({ latestReadingMinutes: null })
  })

  it('checks several one at a time, newest first', () => {
    const older = session('a', at(1), { endedAt: at(5, 10), autoClosed: true })
    const newer = session('b', at(10), { endedAt: at(14, 10), autoClosed: true, playthroughId: 'p2' })
    expect(sessionPrompt(input([older, newer]), at(33))).toMatchObject({ sessionId: 'b', game: { title: 'Nine Sols' } })
  })

  it('puts the live question before an unchecked session, since only that one runs out', () => {
    const closed = session('a', at(1), { endedAt: at(5, 10), autoClosed: true })
    const open = session('b', at(19))
    expect(sessionPrompt(input([closed, open]), at(23))).toMatchObject({ kind: 'stillPlaying', sessionId: 'b' })
  })

  it('ignores deleted sessions', () => {
    const deleted = { deletedAt: at(24) }
    const closed = session('a', at(1), { endedAt: at(5, 10), autoClosed: true, ...deleted })
    expect(sessionPrompt(input([closed, session('b', at(19), deleted)]), at(23))).toBeNull()
  })
})

describe('msToNextSessionCheck', () => {
  const MIN = 60_000
  it('is null with no open session', () => {
    expect(msToNextSessionCheck([], at(20), 240)).toBeNull()
  })
  it('waits for the prompt, then for the auto-close time', () => {
    const s = [session('a', at(19))]
    expect(msToNextSessionCheck(s, at(22, 30), 240)).toBe(30 * MIN)
    expect(msToNextSessionCheck(s, at(23), 240)).toBe(10 * MIN)
    expect(msToNextSessionCheck(s, at(23, 8), 240)).toBe(2 * MIN)
  })
  it('is null once past the auto-close time, so a failed close is not retried in a loop', () => {
    expect(msToNextSessionCheck([session('a', at(19))], at(23, 10), 240)).toBeNull()
  })
  it('never exceeds a day: browser timers over 24.8 days fire at once', () => {
    expect(msToNextSessionCheck([session('a', at(19))], at(19), 60 * 24 * 60)).toBe(24 * 60 * MIN)
  })
})

describe('parseReviewEnd', () => {
  const closed = { startedAt: at(19, 0, 30), endedAt: at(23, 10, 30) }
  const now = at(33)
  const parse = (value: string) => parseReviewEnd(closed, value, now)

  it('keeps the exact end time when the box is untouched', () => {
    expect(parse(localInputValue(closed.endedAt))).toEqual({ endedAt: closed.endedAt })
  })
  it('takes an earlier or later time', () => {
    expect(parse(localInputValue(at(21, 15)))).toEqual({ endedAt: at(21, 15) })
    expect(parse(localInputValue(at(25)))).toEqual({ endedAt: at(25) })
  })
  it('counts the minute it started in as the start, not as before it', () => {
    expect(parse(localInputValue(closed.startedAt))).toEqual({ endedAt: closed.startedAt })
  })
  it('refuses before the start, the future, and an empty box', () => {
    expect(parse(localInputValue(at(18, 59)))).toEqual({ problem: 'beforeStart' })
    expect(parse(localInputValue(at(33, 1)))).toEqual({ problem: 'future' })
    expect(parse('')).toEqual({ problem: 'missing' })
  })
})

describe('localInputValue', () => {
  it('is local date and time to the minute, as a datetime-local box wants it', () => {
    const local = new Date(2026, 0, 5, 7, 8, 59)
    expect(localInputValue(local.toISOString())).toBe('2026-01-05T07:08')
  })
})
