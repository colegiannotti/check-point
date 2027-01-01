import { describe, expect, it } from 'vitest'
import { clockCheck, clockDoubt, clockDoubtText, isClockMinutes, lastClockTime } from './clockRule'
import type { ClockReading, Playthrough, Session } from './types'

/** 2026-12-<d> at hh:mm UTC. */
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h, m)).toISOString()
const base = (id: string) => ({ id, createdAt: at(1, 0), updatedAt: at(1, 0), deletedAt: null })
const run = (id: string): Playthrough => ({
  ...base(id), gameId: 'g', platform: null, label: '', startedAt: at(1, 0), endedAt: null, endedOn: null, outcome: null,
})
const reading = (inGameMinutes: number, takenAt: string, extra: Partial<ClockReading> = {}): ClockReading => ({
  ...base(`r-${takenAt}`), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra,
})
const session = (startedAt: string, endedAt: string): Session => ({
  ...base(`s-${startedAt}`), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null,
})

describe('isClockMinutes', () => {
  it('takes whole minutes from 0 up, and nothing else', () => {
    expect([0, 505].map(isClockMinutes)).toEqual([true, true])
    expect([-1, 1.5, NaN, Infinity].map(isClockMinutes)).toEqual([false, false, false, false])
  })
})

describe('lastClockTime', () => {
  it('is the run’s latest clock time up to the moment the clock was read', () => {
    const readings = [reading(505, at(20, 22)), reading(315, at(15, 0)), reading(900, at(21, 9))]
    expect(lastClockTime(readings, 'p', at(20, 23))).toEqual({ minutes: 505, takenAt: at(20, 22) })
  })

  it('skips deleted clock times and other runs, and can be null', () => {
    const readings = [reading(505, at(20, 22), { deletedAt: at(20, 23) }), reading(90, at(20, 21), { playthroughId: 'p2' })]
    expect(lastClockTime(readings, 'p', at(21, 0))).toBeNull()
  })
})

describe('clockDoubt', () => {
  /** 8:25 at 20:00, read again 2 hours later. */
  const check = { last: { minutes: 505, takenAt: at(20, 20) }, readAt: at(20, 22) }

  it('accepts the same time, and any gain that fits in the real time since', () => {
    expect(clockDoubt(check, 505)).toBeNull()
    expect(clockDoubt(check, 505 + 120)).toBeNull()
  })

  it('doubts a clock lower than the last one (the 8:25 then 0:30 case)', () => {
    expect(clockDoubt(check, 30)).toBe('lower')
    expect(clockDoubt(check, 504)).toBe('lower')
  })

  it('doubts a gain bigger than the real time since, with 5 minutes of slack', () => {
    expect(clockDoubt(check, 505 + 125)).toBeNull()
    expect(clockDoubt(check, 505 + 126)).toBe('tooFast')
  })

  it('has nothing to compare a first clock time with', () => {
    expect(clockDoubt({ ...check, last: null }, 5331)).toBeNull()
  })
})

describe('clockDoubtText', () => {
  const input = (sessions: Session[] = [], clockReadings = [reading(505, at(20, 20))]) => ({
    playthroughs: [run('p'), run('p2')], sessions, clockReadings,
  })
  const text = (data: ReturnType<typeof input>, minutes: number, readAt = at(20, 22), now = readAt) =>
    clockDoubtText(clockCheck(data, 'p', { readAt }, now), minutes)

  it('is null when nothing looks wrong', () => {
    expect(text(input(), 600)).toBeNull()
  })

  it('names the last clock time and what saving does to the playtime', () => {
    expect(text(input(), 30)).toBe(
      'Your last clock time was 8:25. Saving this changes your playtime from 8h 25m to 30m. Right if you loaded an older save.',
    )
  })

  it('says how much too fast it is', () => {
    expect(text(input(), 5331)).toBe(
      'That’s 80h 26m more than your last clock time (8:25), but only 2h 0m have passed. Saving this changes your playtime from 8h 25m to 88h 51m. Is it a typo?',
    )
  })

  it('uses the playtime Home shows: every run of the game, and sessions since the last clock time', () => {
    const data = input([session(at(20, 21), at(20, 22))], [reading(505, at(20, 20)), reading(600, at(10, 0), { playthroughId: 'p2' })])
    expect(text(data, 30)).toContain('from 19h 25m to 10h 30m.')
  })

  it('counts sessions after the clock time on top of it', () => {
    expect(text(input([session(at(21, 1), at(21, 2))]), 30, at(20, 22), at(21, 3))).toContain('from 9h 25m to 1h 30m.')
  })

  it('leaves the playtime out when a later clock time decides it', () => {
    const data = input([], [reading(505, at(20, 20)), reading(700, at(21, 9))])
    expect(text(data, 30, at(20, 22), at(21, 10))).toBe('Your last clock time was 8:25. Right if you loaded an older save.')
  })
})
