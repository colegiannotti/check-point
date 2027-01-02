import { describe, expect, it } from 'vitest'
import { clockTimeAnswer, clockTimeScreen, hasFreeDate, readWhen, whenText, type ClockTimeForm, type ClockTimeScreen } from './clockEdit'
import type { ClockReading, Game, Playthrough, Session } from './types'

/** 2027-01-<d> at hh:mm on this device's clock, which is what the date box speaks. */
const at = (d: number, h = 12, m = 0) => new Date(2027, 0, d, h, m).toISOString()
const NOW = at(10, 20)
const base = (id: string) => ({ id, createdAt: at(1), updatedAt: at(1), deletedAt: null })
const game: Game = {
  ...base('g'), title: 'Silksong', coverArtUrl: null, stage: 'playing', upNextPosition: null, releaseDate: null, dayOne: false,
  completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null,
  endless: false, platform: null,
}
const run = (extra: Partial<Playthrough> = {}): Playthrough => ({
  ...base('p'), gameId: 'g', platform: 'PS5', label: '', startedAt: at(1), endedAt: null, endedOn: null, outcome: null, ...extra,
})
const session: Session = { ...base('s'), playthroughId: 'p', startedAt: at(6, 20, 5), endedAt: at(6, 20, 47), endState: 'known', stillPlayingAt: null }
const clock = (id: string, takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(id), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra,
})
const readings = [
  clock('a', at(5), 500),
  clock('b', at(6, 20, 5), 533, { sessionId: 's', source: 'sessionStart' }),
  clock('c', at(10, 9), 705, { source: 'weekly' }),
]
const input = { games: [game], playthroughs: [run()], sessions: [session], clockReadings: readings }
const open = (target: Parameters<typeof clockTimeScreen>[0], i = input): ClockTimeScreen => clockTimeScreen(target, i, NOW)!
const answer = (s: ClockTimeScreen, form: Partial<ClockTimeForm>, i = input) => clockTimeAnswer(s, i, { ...s.saved, ...form }, NOW)

describe('the date box', () => {
  it('holds the local day and minute, and reads them back', () => {
    expect(whenText(at(6, 8, 5))).toBe('2027-01-06T08:05')
    expect(readWhen('2027-01-06T08:05', NOW)).toEqual({ time: at(6, 8, 5) })
  })

  it('refuses an empty one and a moment still to come', () => {
    expect(readWhen('', NOW)).toEqual({ problem: 'Pick the day and time.' })
    expect(readWhen('2027-01-10T20:01', NOW)).toEqual({ problem: 'That’s still to come.' })
  })
})

describe('hasFreeDate', () => {
  it('only a clock time I added on its own has a date to change', () => {
    expect(readings.map((r) => hasFreeDate(r, input))).toEqual([true, false, false])
  })

  it('one whose session was deleted has too', () => {
    expect(hasFreeDate(readings[1], { ...input, sessions: [{ ...session, deletedAt: NOW }] })).toBe(true)
  })

  it('the hours of a game I played before have none', () => {
    expect(hasFreeDate(readings[0], { ...input, playthroughs: [run({ outcome: 'finished', endedOn: '2019' })] })).toBe(false)
  })
})

describe('changing one', () => {
  it('starts as it’s saved, and says where it comes from and what is around it', () => {
    expect(open({ readingId: 'b' })).toMatchObject({
      game: { title: 'Silksong' }, freeDate: false, saved: { clock: { hours: '8', minutes: '53' } },
      origin: 'Wed, Jan 6, 8:05 PM · Start of a session', around: 'Before it: 8:20 · After it: 11:45',
    })
    expect(open({ readingId: 'a' })).toMatchObject({ freeDate: true, origin: 'Clock time', around: 'After it: 8:53' })
  })

  it('has nothing to save until something changed', () => {
    expect(answer(open({ readingId: 'b' }), {}).changes).toBeNull()
    expect(answer(open({ readingId: 'b' }), { clock: { hours: '8', minutes: '50' } }).changes).toEqual({ inGameMinutes: 530 })
    expect(answer(open({ readingId: 'a' }), { when: whenText(at(4)) }).changes).toEqual({ takenAt: at(4) })
  })

  it('has nothing to save while a box isn’t right', () => {
    expect(answer(open({ readingId: 'a' }), { clock: { hours: '8', minutes: '75' } }).changes).toBeNull()
    expect(answer(open({ readingId: 'a' }), { when: '' })).toMatchObject({ changes: null, problem: 'Pick the day and time.' })
  })

  it('warns against the one before and the one after', () => {
    const b = open({ readingId: 'b' })
    expect(answer(b, { clock: { hours: '8', minutes: '00' } }).warning).toContain('The clock time before it was 8:20')
    expect(answer(b, { clock: { hours: '18', minutes: '53' } }).warning).toContain('The clock time after it was 11:45')
  })

  it('is null for one that is gone', () => {
    expect(clockTimeScreen({ readingId: 'x' }, input, NOW)).toBeNull()
    expect(clockTimeScreen({ readingId: 'a' }, { ...input, clockReadings: [{ ...readings[0], deletedAt: NOW }] }, NOW)).toBeNull()
    expect(clockTimeScreen({ readingId: 'a' }, { ...input, games: [] }, NOW)).toBeNull()
  })
})

describe('adding one', () => {
  const add = () => open({ playthroughId: 'p' })

  it('starts empty, now', () => {
    expect(add()).toMatchObject({ freeDate: true, saved: { clock: { hours: '', minutes: '' }, when: whenText(NOW) }, around: 'Before it: 11:45' })
    expect(answer(add(), {})).toMatchObject({ changes: null, problem: null })
  })

  it('saves the exact moment, or the one I picked', () => {
    expect(answer(add(), { clock: { hours: '12', minutes: '00' } })).toMatchObject({ changes: { inGameMinutes: 720, takenAt: NOW }, warning: null })
    const earlier = answer(add(), { clock: { hours: '8', minutes: '30' }, when: whenText(at(6, 9)) })
    expect(earlier).toMatchObject({ changes: { inGameMinutes: 510, takenAt: at(6, 9) }, warning: null, around: 'Before it: 8:20 · After it: 8:53' })
  })
})
