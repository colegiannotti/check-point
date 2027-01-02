import { describe, expect, it } from 'vitest'
import {
  msToNextSessionCheck,
  playedFromClock,
  playedFromLength,
  sessionPrompt,
  waitingSessions,
  type ReviewPrompt,
  type SessionPromptInput,
} from './sessionPrompt'
import type { ClockReading, Game, Playthrough, Session } from './types'

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0, ss = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm, ss)).toISOString()
const base = (id: string) => ({ id, createdAt: at(0), updatedAt: at(0), deletedAt: null })

const game = (id: string, title: string): Game => ({
  ...base(id), title, coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
})
const run = (id: string, gameId: string): Playthrough => ({
  ...base(id), gameId, platform: null, label: '', startedAt: at(0), endedAt: null, endedOn: null, outcome: null,
})
const session = (id: string, startedAt: string, extra: Partial<Session> = {}): Session => ({
  ...base(id), playthroughId: 'p1', startedAt, endedAt: null, endState: 'known', stillPlayingAt: null, ...extra,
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

  const closed = session('a', at(19), { endedAt: at(23, 10), endState: 'unchecked' })
  const startReading = { ...reading(505, at(19)), sessionId: 'a', source: 'sessionStart' as const }

  it('asks to check an auto-closed session, with its clock time at the start', () => {
    // The older reading doesn't matter.
    const data = input([closed], [reading(100, at(12)), startReading])
    expect(sessionPrompt(data, at(33))).toEqual({
      kind: 'review',
      sessionId: 'a',
      game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
      startedAt: at(19),
      endedAt: at(23, 10),
      clockAtStart: { minutes: 505, estimated: false },
      clockTells: true,
      // Read off the game now, though it's saved at the guessed end.
      clockCheck: { last: { minutes: 505, takenAt: at(19) }, next: null, readAt: at(33), playtime: { nowMinutes: 505, atZeroMinutes: 0 } },
    })
  })

  it("the clock can't tell once I've played on: a later session or clock time in that run", () => {
    const tells = (sessions: Session[], readings: ClockReading[] = []) =>
      sessionPrompt(input([closed, ...sessions], [startReading, ...readings]), at(40))
    const next = session('n', at(30), { endedAt: at(31) })
    expect(tells([next])).toMatchObject({ sessionId: 'a', clockTells: false })
    expect(tells([], [reading(900, at(30))])).toMatchObject({ clockTells: false })
    // Another run has its own clock, and a deleted session wasn't played.
    expect(tells([{ ...next, playthroughId: 'p2' }, { ...next, id: 'd', deletedAt: at(32) }])).toMatchObject({ clockTells: true })
  })

  it('leaves a session put off with Later, or untimed, alone', () => {
    for (const endState of ['later', 'untimed'] as const) {
      expect(sessionPrompt(input([{ ...closed, endState }]), at(33))).toBeNull()
    }
  })

  it('asks about a session put off with Later when I open it, but the live question goes first', () => {
    const later = { ...closed, endState: 'later' as const }
    expect(sessionPrompt(input([later]), at(33), 'a')).toMatchObject({ kind: 'review', sessionId: 'a' })
    expect(sessionPrompt(input([later, session('b', at(29))]), at(33), 'a')).toMatchObject({ kind: 'stillPlaying', sessionId: 'b' })
    // Answered meanwhile.
    expect(sessionPrompt(input([{ ...closed, endState: 'untimed' }]), at(33), 'a')).toBeNull()
  })

  it('after a quick start, estimates it: last clock time plus the sessions since', () => {
    const earlier = session('b', at(14), { endedAt: at(15) })
    const later = session('c', at(25), { endedAt: at(26) })
    const data = input([closed, earlier, later], [reading(100, at(12)), reading(900, at(30))])
    expect(sessionPrompt(data, at(33))).toMatchObject({ clockAtStart: { minutes: 160, estimated: true } })
  })

  it('has no clock at the start without an earlier clock time', () => {
    const earlier = session('b', at(14), { endedAt: at(15) })
    expect(sessionPrompt(input([closed, earlier], [reading(900, at(30))]), at(33))).toMatchObject({ clockAtStart: null })
  })

  it('checks several one at a time, newest first', () => {
    const older = session('a', at(1), { endedAt: at(5, 10), endState: 'unchecked' })
    const newer = session('b', at(10), { endedAt: at(14, 10), endState: 'unchecked', playthroughId: 'p2' })
    expect(sessionPrompt(input([older, newer]), at(33))).toMatchObject({ sessionId: 'b', game: { title: 'Nine Sols' } })
  })

  it('puts the live question before an unchecked session, since only that one runs out', () => {
    const closed = session('a', at(1), { endedAt: at(5, 10), endState: 'unchecked' })
    const open = session('b', at(19))
    expect(sessionPrompt(input([closed, open]), at(23))).toMatchObject({ kind: 'stillPlaying', sessionId: 'b' })
  })

  it('ignores deleted sessions', () => {
    const deleted = { deletedAt: at(24) }
    const closed = session('a', at(1), { endedAt: at(5, 10), endState: 'unchecked', ...deleted })
    expect(sessionPrompt(input([closed, session('b', at(19), deleted)]), at(23))).toBeNull()
  })
})

describe('waitingSessions', () => {
  it("lists the sessions put off with Later, newest first, with their game", () => {
    const put = (id: string, startedAt: string, extra: Partial<Session> = {}) =>
      session(id, startedAt, { endedAt: at(20), endState: 'later', ...extra })
    const data = input([
      put('old', at(1)), put('new', at(10), { playthroughId: 'p2' }), put('gone', at(11), { deletedAt: at(12) }),
      put('asks', at(12), { endState: 'unchecked' }), put('untimed', at(13), { endState: 'untimed' }),
    ])
    expect(waitingSessions(data)).toEqual([
      { sessionId: 'new', title: 'Nine Sols', startedAt: at(10) },
      { sessionId: 'old', title: 'Final Fantasy VII', startedAt: at(1) },
    ])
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

const review = (clockAtStart: ReviewPrompt['clockAtStart']): ReviewPrompt => ({
  clockCheck: { last: null, next: null, readAt: at(33), playtime: null },
  kind: 'review',
  sessionId: 'a',
  game: { gameId: 'g1', title: 'Final Fantasy VII', coverArtUrl: null },
  startedAt: at(19),
  endedAt: at(23, 10),
  clockAtStart,
  clockTells: true,
})

describe('playedFromClock', () => {
  const prompt = review({ minutes: 505, estimated: false }) // 8:25 at 19:00

  it('ends the session after the time the clock gained', () => {
    expect(playedFromClock(prompt, 600, at(33))).toEqual({ playedMinutes: 95, endedAt: at(20, 35) })
  })
  it('can be longer than the guess', () => {
    expect(playedFromClock(prompt, 505 + 300, at(33))).toEqual({ playedMinutes: 300, endedAt: at(24) })
  })
  it("can't tell with no clock time at the start, or a lower one now (older save)", () => {
    expect(playedFromClock(review(null), 600, at(33))).toEqual({ needsLength: 'noStart' })
    expect(playedFromClock(prompt, 504, at(33))).toEqual({ needsLength: 'lower' })
  })
  it("can't tell when the clock gained more than the time that has passed", () => {
    expect(playedFromClock(prompt, 505 + 66, at(20))).toEqual({ needsLength: 'tooLong' })
  })
  it('allows 5 minutes of slack for rounding and slow typing, but never ends in the future', () => {
    expect(playedFromClock(prompt, 505 + 65, at(20))).toEqual({ playedMinutes: 60, endedAt: at(20) })
  })
})

describe('playedFromLength', () => {
  it('ends the session that long after the start', () => {
    expect(playedFromLength(review(null), 90, at(33))).toEqual({ playedMinutes: 90, endedAt: at(20, 30) })
  })
  it('refuses more time than has passed since the start', () => {
    expect(playedFromLength(review(null), 61, at(20))).toBeNull()
    expect(playedFromLength(review(null), 60, at(20))).toEqual({ playedMinutes: 60, endedAt: at(20) })
  })
})
