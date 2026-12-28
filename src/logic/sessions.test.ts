import { describe, expect, it } from 'vitest'
import {
  AUTO_CLOSE_GRACE_MINUTES,
  autoCloseEndTime,
  confirmStillPlaying,
  endSession,
  isOverdue,
  isPastAutoClose,
  nextPromptAt,
  openSessions,
  planAutoClose,
  planSessionStart,
} from './sessions'
import type { Session } from './types'

const MAX = 240 // the default 4 hours

/** 2026-12-15 at hh:mm UTC (minutes may exceed 59; hours may exceed 23). */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()

function session(id: string, startedAt: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    createdAt: startedAt,
    updatedAt: startedAt,
    deletedAt: null,
    playthroughId: 'p',
    startedAt,
    endedAt: null,
    endState: 'known',
    stillPlayingAt: null,
    ...extra,
  }
}

describe('openSessions', () => {
  it('returns live sessions with no end time', () => {
    const open = session('a', at(19))
    const ended = session('b', at(10), { endedAt: at(11) })
    const deleted = session('c', at(12), { deletedAt: at(13) })
    expect(openSessions([open, ended, deleted])).toEqual([open])
  })
})

describe('the "Are you still playing?" prompt', () => {
  const s = session('a', at(19))

  it('comes due one max after the start', () => {
    expect(nextPromptAt(s, MAX)).toBe(at(23))
  })

  it('is overdue at exactly the max, not a minute before', () => {
    expect(isOverdue(s, at(22, 59), MAX)).toBe(false)
    expect(isOverdue(s, at(23), MAX)).toBe(true)
    expect(isOverdue(s, at(23, 30), MAX)).toBe(true)
  })

  it('follows the session max setting', () => {
    expect(isOverdue(s, at(20), 60)).toBe(true)
    expect(isOverdue(s, at(20), 61)).toBe(false)
  })

  it('is never overdue for an ended or deleted session', () => {
    expect(isOverdue({ ...s, endedAt: at(20) }, at(30), MAX)).toBe(false)
    expect(isOverdue({ ...s, deletedAt: at(20) }, at(30), MAX)).toBe(false)
  })
})

describe('auto-close end time', () => {
  it('is start + max + 10 min', () => {
    expect(AUTO_CLOSE_GRACE_MINUTES).toBe(10)
    expect(autoCloseEndTime(session('a', at(19)), MAX)).toBe(at(23, 10))
    expect(autoCloseEndTime(session('a', at(19)), 90)).toBe(at(20, 40))
  })

  it('the deadline passes at exactly that time', () => {
    const s = session('a', at(19))
    expect(isPastAutoClose(s, at(23, 9), MAX)).toBe(false)
    expect(isPastAutoClose(s, at(23, 10), MAX)).toBe(true)
  })
})

describe('"Yes, still playing"', () => {
  const s = session('a', at(19))

  it('returns now as the new stillPlayingAt', () => {
    expect(confirmStillPlaying(s, at(23, 5), MAX)).toBe(at(23, 5))
  })

  it('pushes the next prompt out by one max from the tap', () => {
    const confirmed = { ...s, stillPlayingAt: confirmStillPlaying(s, at(23, 5), MAX) }
    expect(nextPromptAt(confirmed, MAX)).toBe(at(27, 5))
    expect(isOverdue(confirmed, at(23, 6), MAX)).toBe(false)
    expect(isOverdue(confirmed, at(27, 5), MAX)).toBe(true)
  })

  it('moves the auto-close end time with it', () => {
    const confirmed = { ...s, stillPlayingAt: at(23, 5) }
    expect(autoCloseEndTime(confirmed, MAX)).toBe(at(27, 15))
  })

  it('is refused once the auto-close deadline has passed', () => {
    expect(() => confirmStillPlaying(s, at(23, 10), MAX)).toThrow(/auto-close/)
  })

  it('is refused for an ended session', () => {
    expect(() => confirmStillPlaying({ ...s, endedAt: at(20) }, at(20, 30), MAX)).toThrow(/isn't open/)
  })
})

describe('endSession (ending by hand)', () => {
  const s = session('a', at(19))

  it('uses now', () => {
    expect(endSession(s, at(21, 30), MAX)).toEqual({ endedAt: at(21, 30), endState: 'known' })
  })

  it('still uses now while the prompt waits for an answer', () => {
    expect(endSession(s, at(23, 9), MAX)).toEqual({ endedAt: at(23, 9), endState: 'known' })
  })

  it('uses the auto-close end time once the deadline has passed', () => {
    expect(endSession(s, at(40), MAX)).toEqual({ endedAt: at(23, 10), endState: 'unchecked' })
  })

  it('refuses a session that is not open', () => {
    expect(() => endSession({ ...s, endedAt: at(20) }, at(21), MAX)).toThrow(/isn't open/)
    expect(() => endSession({ ...s, deletedAt: at(20) }, at(21), MAX)).toThrow(/isn't open/)
  })

  it('refuses an end time before the start', () => {
    expect(() => endSession(s, at(18), MAX)).toThrow(/starts at/)
  })
})

describe('planSessionStart (one open session at a time)', () => {
  it('with nothing open, only creates the new session', () => {
    const ended = session('old', at(10), { endedAt: at(11) })
    expect(planSessionStart([ended], at(19), MAX)).toEqual({
      toEnd: [],
      newSession: { startedAt: at(19), endedAt: null, endState: 'known', stillPlayingAt: null },
    })
  })

  it('ends the open session at now first', () => {
    const open = session('a', at(17))
    expect(planSessionStart([open], at(19), MAX).toEnd).toEqual([
      { id: 'a', endedAt: at(19), endState: 'known' },
    ])
  })

  it('auto-closes an open session that is past its deadline', () => {
    const forgotten = session('a', at(1))
    expect(planSessionStart([forgotten], at(19), MAX).toEnd).toEqual([
      { id: 'a', endedAt: at(5, 10), endState: 'unchecked' },
    ])
  })

  it('ends every open session if somehow more than one is open', () => {
    const plan = planSessionStart([session('a', at(17)), session('b', at(18))], at(19), MAX)
    expect(plan.toEnd.map((e) => e.id)).toEqual(['a', 'b'])
  })
})

describe('planAutoClose (the app-open check)', () => {
  // Started 19:00 with the 4-hour max: prompt due 23:00, auto-close deadline 23:10.
  const open = session('a', at(19))

  it('does nothing with no open session', () => {
    expect(planAutoClose([], at(30), MAX)).toEqual([])
    expect(planAutoClose([session('old', at(1), { endedAt: at(2) })], at(30), MAX)).toEqual([])
  })

  it('does nothing before the deadline, even with the prompt already due', () => {
    expect(planAutoClose([open], at(20), MAX)).toEqual([])
    expect(planAutoClose([open], at(23, 9), MAX)).toEqual([])
  })

  it('closes at exactly the deadline', () => {
    expect(planAutoClose([open], at(23, 10), MAX)).toEqual([{ id: 'a', endedAt: at(23, 10), endState: 'unchecked' }])
  })

  it('opened days later, still ends at start + max + 10 min, not now', () => {
    expect(planAutoClose([open], at(24 * 3), MAX)).toEqual([{ id: 'a', endedAt: at(23, 10), endState: 'unchecked' }])
  })

  it('after a Yes, ends at last Yes + max + 10 min', () => {
    const confirmed = session('a', at(19), { stillPlayingAt: at(23, 5) })
    expect(planAutoClose([confirmed], at(27, 14), MAX)).toEqual([])
    expect(planAutoClose([confirmed], at(30), MAX)).toEqual([{ id: 'a', endedAt: at(27, 15), endState: 'unchecked' }])
  })

  it('follows the session max setting', () => {
    expect(planAutoClose([open], at(20, 10), 60)).toEqual([{ id: 'a', endedAt: at(20, 10), endState: 'unchecked' }])
  })

  it('ignores deleted sessions', () => {
    expect(planAutoClose([session('d', at(1), { deletedAt: at(2) })], at(30), MAX)).toEqual([])
  })

  it('closes only the overdue ones if somehow more than one is open', () => {
    const plan = planAutoClose([session('old', at(1)), session('new', at(29))], at(30), MAX)
    expect(plan.map((c) => c.id)).toEqual(['old'])
  })
})
