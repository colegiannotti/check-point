import { describe, expect, it } from 'vitest'
import {
  asksStartClock, nextStopDraft, readStopDrafts, stopChanges, stopClock, stopScreen, waitingStops,
  type StopDraft, type StopReady, type StopScreenInput,
} from './stopScreen'
import type { ClockReading, Game, Playthrough, Session } from './types'

/** A time on 2026-12-<d> at hh:mm UTC. */
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h, m)).toISOString()
const base = (id: string) => ({ id, createdAt: at(1, 0), updatedAt: at(1, 0), deletedAt: null })
const game: Game = {
  ...base('g'), title: 'Final Fantasy VII', coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
}
const playthrough: Playthrough = {
  ...base('p'), gameId: 'g', platform: null, label: '', startedAt: at(1, 0), endedAt: null, endedOn: null, outcome: null,
}
const session = (id: string, startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session => ({
  ...base(id), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra,
})
const reading = (takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(`r-${takenAt}`), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra,
})
/** Clock 8:25 the evening before, then a session 20:00 to 20:42. */
const input = (parts: Partial<StopScreenInput> = {}): StopScreenInput => ({
  games: [game], playthroughs: [playthrough], sessions: [session('s', at(20, 20), at(20, 20, 42))],
  clockReadings: [reading(at(19, 22), 505)], sessionMaxMinutes: 240, ...parts,
})
const ready = (parts: Partial<StopScreenInput> = {}, now = at(20, 20, 42)) => stopScreen(input(parts), 's', now) as StopReady
const clock = (hours: string, minutes: string) => ({ hours, minutes })
const EMPTY = clock('', '')
const draft = (extra: Partial<StopDraft> = {}): StopDraft => ({
  sessionId: 's', text: '', startedAt: null, clock: EMPTY, useClockLength: false, ...extra,
})

describe('asksStartClock', () => {
  it('only while the playthrough has no clock time', () => {
    expect(asksStartClock('p', [])).toBe(true)
    expect(asksStartClock('p', [reading(at(19, 22), 505, { deletedAt: at(19, 23) })])).toBe(true)
    expect(asksStartClock('p', [reading(at(19, 22), 505, { playthroughId: 'other' })])).toBe(true)
    expect(asksStartClock('p', [reading(at(19, 22), 505)])).toBe(false)
  })
})

describe('stopScreen', () => {
  it('shows the ended session and what the clock should say', () => {
    expect(ready()).toEqual({
      kind: 'ready', sessionId: 's', game: { gameId: 'g', title: 'Final Fantasy VII', coverArtUrl: null },
      startedAt: at(20, 20), endedAt: at(20, 20, 42), sessionMinutes: 42, estimateMinutes: 547,
      clockAtStart: { minutes: 505, estimated: true }, canUndo: true,
      clockCheck: { last: { minutes: 505, takenAt: at(19, 22) }, next: null, readAt: at(20, 20, 42), playtime: { nowMinutes: 547, atZeroMinutes: 0 } },
    })
  })

  it('opened days later, still goes by what was known when the session ended', () => {
    const later = { sessions: [...input().sessions, session('s2', at(21, 20), at(21, 21))], clockReadings: [reading(at(19, 22), 505), reading(at(21, 21), 900)] }
    expect(ready(later, at(22, 9))).toMatchObject({ estimateMinutes: 547, clockCheck: { last: { minutes: 505 }, playtime: null } })
  })

  it('has no estimate after an untimed session, so nothing wrong can be confirmed', () => {
    const untimed = session('u', at(20, 10), at(20, 14, 10), { endState: 'untimed' })
    expect(ready({ sessions: [...input().sessions, untimed] })).toMatchObject({
      estimateMinutes: null, clockAtStart: null, clockCheck: { last: { minutes: 505 } },
    })
  })

  it('has no estimate without an earlier clock time', () => {
    expect(ready({ clockReadings: [] })).toMatchObject({ estimateMinutes: null, clockCheck: { last: null }, clockAtStart: null })
  })

  it('offers Undo only while the session could still be running', () => {
    expect(ready({}, at(21, 0, 9)).canUndo).toBe(true)
    expect(ready({}, at(21, 0, 10)).canUndo).toBe(false) // start + 4 h + 10 min
    expect(ready({ sessions: [...input().sessions, session('s2', at(20, 20, 50), null)] }, at(20, 21)).canUndo).toBe(false)
  })

  it('is unavailable for a session that is running, deleted or unknown', () => {
    const none = { kind: 'unavailable' }
    expect(stopScreen(input({ sessions: [session('s', at(20, 20), null)] }), 's', at(20, 21))).toEqual(none)
    expect(stopScreen(input({ sessions: [session('s', at(20, 20), at(20, 21), { deletedAt: at(20, 22) })] }), 's', at(20, 23))).toEqual(none)
    expect(stopScreen(input(), 'nope', at(20, 21))).toEqual(none)
  })
})

describe('stopClock', () => {
  const fine = { valid: true, warning: null, shorter: null }

  it('empty boxes are fine and give no clock time; 75 minutes is not', () => {
    expect(stopClock(ready(), EMPTY)).toEqual({ ...fine, minutes: null })
    expect(stopClock(ready(), clock('9', '75'))).toEqual({ ...fine, valid: false, minutes: null })
  })

  it('offers the clock’s length when it gained over 5 minutes less than the timer', () => {
    expect(stopClock(ready(), clock('9', '07'))).toEqual({ ...fine, minutes: 547 })
    expect(stopClock(ready(), clock('9', '02')).shorter).toBeNull() // 5 less
    expect(stopClock(ready(), clock('9', '01')).shorter).toEqual({ minutes: 36, estimated: true })
    // Known, not estimated, when a clock time was taken at the start.
    const known = ready({ clockReadings: [reading(at(20, 20), 505, { sessionId: 's', source: 'sessionStart' })] })
    expect(stopClock(known, clock('8', '55')).shorter).toEqual({ minutes: 30, estimated: false })
  })

  it('offers nothing when the clock gained nothing, went back, or gained more than the timer', () => {
    for (const c of [clock('8', '25'), clock('7', '00'), clock('10', '30')]) {
      expect(stopClock(ready(), c).shorter).toBeNull()
    }
  })

  it('warns about a clock time that looks wrong', () => {
    // 22h42 of real time since 8:25, plus 5 minutes of slack = 31:12.
    expect(stopClock(ready(), clock('31', '12')).warning).toBeNull()
    expect(stopClock(ready(), clock('31', '13')).warning).toContain('Is it a typo?')
    expect(stopClock(ready(), clock('8', '24')).warning).toContain('Your last clock time was 8:25.')
    expect(stopClock(ready({ clockReadings: [] }), clock('88', '51')).warning).toBeNull()
  })
})

describe('nextStopDraft', () => {
  it('dates the note by its first visible character, and is gone when everything is empty', () => {
    expect(nextStopDraft(null, 's', { text: ' ' }, at(20, 21))).toMatchObject({ text: ' ', startedAt: null })
    const first = nextStopDraft(null, 's', { text: 'M' }, at(20, 21))
    expect(first).toEqual(draft({ text: 'M', startedAt: at(20, 21) }))
    expect(nextStopDraft(first, 's', { text: 'My' }, at(20, 22))?.startedAt).toBe(at(20, 21))
    expect(nextStopDraft(first, 's', { text: '' }, at(20, 22))).toBeNull()
    expect(nextStopDraft(null, 's', { clock: clock('9', '') }, at(20, 21))).toEqual(draft({ clock: clock('9', '') }))
  })

  it('a changed clock drops the choice to use its length', () => {
    const chosen = draft({ clock: clock('8', '55'), useClockLength: true })
    expect(nextStopDraft(chosen, 's', { text: 'a' }, at(20, 21))?.useClockLength).toBe(true)
    expect(nextStopDraft(chosen, 's', { clock: clock('9', '00') }, at(20, 21))?.useClockLength).toBe(false)
  })
})

describe('stopChanges', () => {
  it('saves nothing that was not entered', () => {
    expect(stopChanges(ready(), null)).toEqual({})
    expect(stopChanges(ready(), draft({ text: '  ' }))).toEqual({})
  })

  it('saves the note, the clock and, only when chosen, the clock’s length', () => {
    const d = draft({ text: 'Mythril Mine', startedAt: at(20, 20, 43), clock: clock('8', '55') })
    const saved = { note: { text: 'Mythril Mine', startedAt: at(20, 20, 43) }, clockMinutes: 535 }
    expect(stopChanges(ready(), d)).toEqual(saved)
    expect(stopChanges(ready(), { ...d, useClockLength: true })).toEqual({ ...saved, endedAt: at(20, 20, 30) })
  })
})

describe('waitingStops', () => {
  it('lists what was typed for ended sessions only', () => {
    const drafts = [draft({ text: ' Mythril Mine ' })]
    expect(waitingStops(drafts, input())).toEqual([{ sessionId: 's', title: 'Final Fantasy VII', kind: 'note', text: 'Mythril Mine' }])
    expect(waitingStops([draft({ clock: clock('9', '7') })], input())).toEqual([
      { sessionId: 's', title: 'Final Fantasy VII', kind: 'clock', text: '9:07' },
    ])
    expect(waitingStops(drafts, input({ sessions: [session('s', at(20, 20), null)] }))).toEqual([])
    expect(waitingStops([draft({ text: ' ' })], input())).toEqual([])
  })
})

describe('readStopDrafts', () => {
  it('reads back what was stored and drops anything damaged', () => {
    const good = draft({ text: 'a', startedAt: at(20, 21), clock: clock('9', '07') })
    expect(readStopDrafts(JSON.stringify([good, { text: 'no session' }, null, 7]))).toEqual([good])
    for (const bad of [null, '', '{', '{}', 'null']) expect(readStopDrafts(bad)).toEqual([])
    expect(readStopDrafts(JSON.stringify([{ ...good, startedAt: 'x', clock: 3 }]))).toEqual([draft({ text: 'a' })])
  })
})
