import { describe, expect, it } from 'vitest'
import {
  checkpointAnswer, checkpointChanges, checkpointScreen, nextCheckpointDraft, readCheckpointDrafts, waitingCheckpoints,
  type CheckpointDraft, type CheckpointInput,
} from './checkpoint'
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
const session = (startedAt: string, endedAt: string, extra: Partial<Session> = {}): Session => ({
  ...base(`s-${startedAt}`), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra,
})
const reading = (takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(`r-${takenAt}`), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra,
})
const input = (parts: Partial<CheckpointInput> = {}): CheckpointInput => ({
  games: [game], playthroughs: [playthrough], sessions: [], clockReadings: [], ...parts,
})
const EMPTY = { hours: '', minutes: '' }
const NOW = at(20, 21)
const draft = (extra: Partial<CheckpointDraft> = {}): CheckpointDraft => ({
  playthroughId: 'p', text: '', startedAt: null, asks: null, fields: EMPTY, filledAt: null, ...extra,
})
const typed = (asks: 'clock' | 'length', hours: string, minutes: string, filledAt = NOW) =>
  draft({ asks, fields: { hours, minutes }, filledAt })

describe('checkpointScreen', () => {
  const screen = (parts: Partial<CheckpointInput> = {}) => checkpointScreen(input(parts), 'p', NOW)

  it('asks how long I played while the run has no clock time', () => {
    expect(screen()).toEqual({
      kind: 'ready', game: { gameId: 'g', title: 'Final Fantasy VII', coverArtUrl: null }, asksFirst: 'length', lastClockMinutes: null,
    })
    expect(screen({ clockReadings: [reading(at(19, 22), 505, { deletedAt: NOW })] })).toMatchObject({ asksFirst: 'length' })
  })

  it('asks for the clock once there is one, and shows the last', () => {
    const clockReadings = [reading(at(18, 22), 400), reading(at(19, 22), 505)]
    expect(screen({ clockReadings })).toMatchObject({ asksFirst: 'clock', lastClockMinutes: 505 })
  })

  it('is unavailable when the run or its game is gone', () => {
    expect(screen({ playthroughs: [{ ...playthrough, deletedAt: NOW }] })).toEqual({ kind: 'unavailable' })
    expect(screen({ games: [{ ...game, deletedAt: NOW }] })).toEqual({ kind: 'unavailable' })
    expect(checkpointScreen(input(), 'other', NOW)).toEqual({ kind: 'unavailable' })
  })
})

describe('nextCheckpointDraft', () => {
  const next = (previous: CheckpointDraft | null, changes: Parameters<typeof nextCheckpointDraft>[2], now = NOW) =>
    nextCheckpointDraft(previous, 'p', changes, now)

  it('a note is dated when it was started, the numbers when they were last changed', () => {
    const note = next(null, { text: 'M' })
    expect(note).toEqual(draft({ text: 'M', startedAt: NOW }))
    const both = next(note, { asks: 'clock', fields: { hours: '9', minutes: '' } }, at(20, 22))
    expect(both).toMatchObject({ text: 'M', startedAt: NOW, asks: 'clock', filledAt: at(20, 22) })
    expect(next(both, { text: 'My' }, at(21, 9))).toMatchObject({ startedAt: NOW, filledAt: at(20, 22) })
    expect(next(both, { asks: 'clock', fields: { hours: '9', minutes: '7' } }, at(21, 9))).toMatchObject({ filledAt: at(21, 9) })
  })

  it('is gone when nothing is typed any more, but remembers the other question being picked', () => {
    expect(next(draft({ text: 'M', startedAt: NOW }), { text: '' })).toBeNull()
    expect(next(typed('length', '1', ''), { asks: 'clock', fields: EMPTY })).toEqual(draft({ asks: 'clock' }))
  })
})

describe('checkpointAnswer', () => {
  const answer = (d: CheckpointDraft | null, parts: Partial<CheckpointInput> = {}) => checkpointAnswer(input(parts), 'p', d, NOW)

  it('needs a note, a clock time or a length', () => {
    expect(answer(null)).toEqual({ canSave: false, minutes: null, warning: null })
    expect(answer(draft({ text: '  ' })).canSave).toBe(false)
    expect(answer(draft({ text: 'Mythril Mine', startedAt: NOW })).canSave).toBe(true)
    expect(answer(typed('clock', '9', '07'))).toEqual({ canSave: true, minutes: 547, warning: null })
    expect(answer(typed('length', '1', '30'))).toEqual({ canSave: true, minutes: 90, warning: null })
  })

  it('refuses unfinished numbers and a length of nothing, also with a note', () => {
    expect(answer({ ...typed('clock', '', '75'), text: 'Mythril Mine' }).canSave).toBe(false)
    expect(answer({ ...typed('length', '0', '00'), text: 'Mythril Mine' }).canSave).toBe(false)
    expect(answer(typed('clock', '0', '00')).canSave).toBe(true) // a new save
  })

  it('checks a clock time by when it was typed', () => {
    const clockReadings = [reading(at(20, 12), 505)]
    expect(answer(typed('clock', '0', '30'), { clockReadings }).warning).toContain('Your last clock time was 8:25.')
    expect(answer(typed('clock', '12', '00', at(20, 13)), { clockReadings }).warning).toContain('Is it a typo?')
    expect(answer(typed('clock', '12', '00'), { clockReadings }).warning).toBeNull()
  })

  it('doubts a length that overlaps play already logged, by a session or a clock time', () => {
    const sessions = [session(at(20, 19), at(20, 20, 30))]
    expect(answer(typed('length', '1', '00'), { sessions }).warning).toBe(
      'Part of that overlaps play you already logged, so it adds only 30m to your playtime, not 1h 0m.',
    )
    expect(answer(typed('length', '1', '00'), { clockReadings: [reading(at(20, 20, 50), 505)] }).warning).toContain('adds only 10m')
    // A few minutes over is just a rough guess.
    expect(answer(typed('length', '0', '35'), { sessions }).warning).toBeNull()
    // An untimed session's length isn't counted, so there is nothing to overlap.
    expect(answer(typed('length', '1', '00'), { sessions: [{ ...sessions[0], endState: 'untimed' }] }).warning).toBeNull()
  })

  it('doubts more than 12 hours in one go, which may be a clock time in the wrong box', () => {
    expect(answer(typed('length', '12', '00')).warning).toBeNull()
    expect(answer(typed('length', '18', '49')).warning).toBe('That’s 18h 49m in one go. Is it a typo?')
  })
})

describe('checkpointChanges', () => {
  it('saves only what was entered, each with its own time', () => {
    const note = { text: 'Mythril Mine', startedAt: at(20, 20) }
    expect(checkpointChanges(draft(note))).toEqual({ note })
    expect(checkpointChanges({ ...typed('clock', '9', '07'), ...note })).toEqual({ note, clock: { minutes: 547, readAt: NOW } })
    expect(checkpointChanges(typed('length', '1', '30'))).toEqual({ played: { minutes: 90, endedAt: NOW } })
    expect(checkpointChanges(null)).toEqual({})
  })
})

describe('waitingCheckpoints', () => {
  const waiting = (d: CheckpointDraft, parts: Partial<CheckpointInput> = {}) => waitingCheckpoints([d], input(parts))

  it('shows the note, or else the number', () => {
    const line = { playthroughId: 'p', title: 'Final Fantasy VII' }
    expect(waiting({ ...typed('clock', '9', '7'), text: ' Mythril Mine ' })).toEqual([{ ...line, kind: 'note', text: 'Mythril Mine' }])
    expect(waiting(typed('clock', '9', '7'))).toEqual([{ ...line, kind: 'clock', text: '9:07' }])
    expect(waiting(typed('length', '1', '30'))).toEqual([{ ...line, kind: 'length', text: '1h 30m' }])
    expect(waiting(typed('length', '1', '75'))).toEqual([{ ...line, kind: 'length', text: '1:75' }])
  })

  it('shows nothing when only the question was switched, or the game is gone', () => {
    expect(waiting(draft({ asks: 'clock' }))).toEqual([])
    expect(waiting(draft({ text: 'M' }), { games: [{ ...game, deletedAt: NOW }] })).toEqual([])
  })
})

describe('readCheckpointDrafts', () => {
  it('reads back what was stored, and leaves out anything damaged', () => {
    const good = { ...typed('length', '1', '30'), text: 'Mythril Mine', startedAt: at(20, 20) }
    expect(readCheckpointDrafts(JSON.stringify([good, null, { playthroughId: 'p' }, 'x']))).toEqual([good])
    for (const raw of [null, 'nope', '{}']) expect(readCheckpointDrafts(raw)).toEqual([])
    // Numbers without their question or time can't be told apart, so only the note is kept.
    expect(readCheckpointDrafts(JSON.stringify([{ ...good, asks: 'x' }]))).toEqual([{ ...good, asks: null, fields: EMPTY, filledAt: null }])
    expect(readCheckpointDrafts(JSON.stringify([{ ...good, filledAt: 'x' }]))).toEqual([{ ...good, fields: EMPTY, filledAt: null }])
  })
})
