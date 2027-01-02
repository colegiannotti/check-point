import { describe, expect, it } from 'vitest'
import { clockCheck, clockDoubt, clockDoubtText, isClockMinutes, lastClockTime, nextClockTime } from './clockRule'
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

describe('nextClockTime', () => {
  it('is the run’s first clock time after that moment, or null', () => {
    const readings = [reading(900, at(21, 9)), reading(700, at(21, 1)), reading(505, at(20, 22)), reading(90, at(21, 0), { playthroughId: 'p2' })]
    expect(nextClockTime(readings, 'p', at(20, 22))).toEqual({ minutes: 700, takenAt: at(21, 1) })
    expect(nextClockTime(readings, 'p', at(21, 9))).toBeNull()
  })
})

describe('clockDoubt', () => {
  /** 8:25 at 20:00, read again 2 hours later. */
  const check = { last: { minutes: 505, takenAt: at(20, 20) }, next: null, readAt: at(20, 22) }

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

describe('clockDoubt with a later clock time', () => {
  /** Between 8:25 at 20:00 and 10:25 at 23:00, read at 22:00. */
  const check = { last: { minutes: 505, takenAt: at(20, 20) }, next: { minutes: 625, takenAt: at(20, 23) }, readAt: at(20, 22) }

  it('accepts one that leaves the later one possible', () => {
    expect(clockDoubt(check, 565)).toBeNull()
    expect(clockDoubt(check, 625)).toBeNull()
    expect(clockDoubt(check, 560)).toBeNull() // 65 minutes in an hour, within the slack
  })

  it('doubts one higher than the later one', () => {
    expect(clockDoubt({ ...check, last: null }, 626)).toBe('aboveNext')
  })

  it('doubts one that leaves the later one too much to gain', () => {
    expect(clockDoubt(check, 559)).toBe('nextTooFast')
  })

  it('names the earlier clock time first when both look wrong', () => {
    expect(clockDoubt(check, 30)).toBe('lower')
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
    expect(text(data, 30, at(20, 22), at(21, 10))).toBe('The clock time before it was 8:25. Right if you loaded an older save.')
  })

  it('says what is wrong next to the later clock time', () => {
    const data = input([], [reading(505, at(20, 20)), reading(625, at(20, 23))])
    expect(text(data, 626, at(20, 22), at(21, 10))).toBe(
      'The clock time after it was 10:25, which is lower. Right if you loaded an older save in between.',
    )
    expect(text(data, 505, at(20, 22), at(21, 10))).toBe(
      'The clock time after it was 10:25. That’s 2h 0m more, but only 1h 0m passed in between. Is it a typo?',
    )
  })

  it('a clock time being changed is not compared with itself', () => {
    const last = reading(5050, at(20, 22))
    const data = input([], [reading(505, at(20, 20)), last])
    const check = clockCheck(data, 'p', { readAt: last.takenAt, replaces: last.id }, at(21, 0))
    expect(clockDoubtText(check, 600)).toBeNull()
    expect(clockDoubtText(check, 30)).toBe(
      'Your last clock time was 8:25. Saving this changes your playtime from 84h 10m to 30m. Right if you loaded an older save.',
    )
  })
})
