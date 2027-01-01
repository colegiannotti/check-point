import { describe, expect, it } from 'vitest'
import {
  gamePlaytime,
  playthroughPlaytime,
  sessionDurationMinutes,
  sessionStartEstimate,
  type PlaytimeInput,
} from './playtime'
import type { ClockReading, Playthrough, Session } from './types'

// Small builders: only the fields playtime reads matter; the rest are filler.
const T0 = '2026-12-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: T0, updatedAt: T0, deletedAt: null })

/** A time on 2026-12-<d> at hh:mm UTC. */
const at = (d: number, h: number, m = 0) =>
  `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`
const NOW = at(20, 12)
const DELETED = { deletedAt: at(19, 0) }

function playthrough(id: string, gameId = 'g', extra: Partial<Playthrough> = {}): Playthrough {
  return { ...base(id), gameId, platform: null, label: '', startedAt: at(1, 0), endedAt: null, endedOn: null, outcome: null, ...extra }
}

function session(id: string, startedAt: string, endedAt: string | null, extra: Partial<Session> = {}): Session {
  return { ...base(id), playthroughId: 'p', startedAt, endedAt, endState: 'known', stillPlayingAt: null, ...extra }
}

function reading(id: string, takenAt: string, inGameMinutes: number, extra: Partial<ClockReading> = {}): ClockReading {
  return { ...base(id), playthroughId: 'p', sessionId: null, inGameMinutes, takenAt, source: 'manual', ...extra }
}

function input(parts: Partial<PlaytimeInput>): PlaytimeInput {
  return { playthroughs: [playthrough('p')], sessions: [], clockReadings: [], ...parts }
}

const of = (parts: Partial<PlaytimeInput>) => playthroughPlaytime('p', input(parts), NOW)

describe('sessionDurationMinutes', () => {
  it('is end minus start for a closed session', () => {
    expect(sessionDurationMinutes(session('s', at(10, 18), at(10, 20, 30)), NOW)).toBe(150)
  })

  it('runs an open session until now', () => {
    expect(sessionDurationMinutes(session('s', at(20, 11), null), NOW)).toBe(60)
  })

  it('is never negative when the end was edited to before the start', () => {
    expect(sessionDurationMinutes(session('s', at(10, 20), at(10, 18)), NOW)).toBe(0)
  })
})

describe('playthroughPlaytime: readings only', () => {
  it('is all zero with no readings and no sessions', () => {
    expect(of({})).toEqual({
      latestReadingMinutes: null,
      minutesSinceLatestReading: 0,
      totalMinutes: 0,
      untrackedMinutes: 0,
      untimedCount: 0,
      sessionCount: 0,
      sessionMinutes: 0,
    })
  })

  it('is the reading itself with one reading, and nothing untracked', () => {
    const r = of({ clockReadings: [reading('r1', at(10, 12), 1930)] })
    expect(r.latestReadingMinutes).toBe(1930)
    expect(r.totalMinutes).toBe(1930)
    expect(r.untrackedMinutes).toBe(0)
  })

  it('uses the latest reading by time taken, not by value or array order', () => {
    const r = of({
      clockReadings: [reading('late', at(12, 12), 500), reading('early', at(10, 12), 300)],
    })
    expect(r.totalMinutes).toBe(500)
  })

  it('counts a gap between readings with no session as untracked', () => {
    // Played at a friend's house: 5:00 → 8:00 with nothing recorded.
    const r = of({ clockReadings: [reading('r1', at(10, 12), 300), reading('r2', at(12, 12), 480)] })
    expect(r.totalMinutes).toBe(480)
    expect(r.untrackedMinutes).toBe(180)
  })

  it('breaks takenAt ties by createdAt so the latest never flips', () => {
    const r = of({
      clockReadings: [
        reading('b', at(10, 12), 200, { createdAt: at(10, 13) }),
        reading('a', at(10, 12), 100, { createdAt: at(10, 12) }),
      ],
    })
    expect(r.latestReadingMinutes).toBe(200)
  })
})

describe('playthroughPlaytime: gaps and sessions', () => {
  it('a gap fully covered by a session is not untracked', () => {
    // Session 18:00–20:00; clock 10:00 at start, 11:50 at end (paused in menus).
    const r = of({
      sessions: [session('s', at(10, 18), at(10, 20))],
      clockReadings: [
        reading('r1', at(10, 18), 600, { sessionId: 's', source: 'sessionStart' }),
        reading('r2', at(10, 20), 710, { sessionId: 's', source: 'sessionEnd' }),
      ],
    })
    expect(r.untrackedMinutes).toBe(0)
    expect(r.totalMinutes).toBe(710)
  })

  it('a gap partly covered counts only the play beyond the session time', () => {
    // Clock went 10:00 → 14:00 between readings; only 1 h was recorded.
    const r = of({
      sessions: [session('s', at(11, 18), at(11, 19))],
      clockReadings: [reading('r1', at(10, 12), 600), reading('r2', at(12, 12), 840)],
    })
    expect(r.untrackedMinutes).toBe(180)
  })

  it('only counts the part of a session inside the gap', () => {
    // Session 11:00–13:00 straddles the second reading at 12:00: 60 min inside.
    const r = of({
      sessions: [session('s', at(10, 11), at(10, 13))],
      clockReadings: [reading('r1', at(10, 9), 0), reading('r2', at(10, 12), 120)],
    })
    expect(r.untrackedMinutes).toBe(60)
  })

  it('counts overlapping sessions once', () => {
    // Two edited sessions overlap 18:00–20:00 and 19:00–21:00 = 3 h, not 4 h.
    const r = of({
      sessions: [session('s1', at(10, 18), at(10, 20)), session('s2', at(10, 19), at(10, 21))],
      clockReadings: [reading('r1', at(10, 12), 0), reading('r2', at(11, 12), 300)],
    })
    expect(r.sessionMinutes).toBe(180)
    expect(r.untrackedMinutes).toBe(120)
  })

  it('a clock that went backwards adds no time and nothing negative', () => {
    // Reloaded an older save: 10:00 → 9:30, then on to 12:00.
    const r = of({
      clockReadings: [
        reading('r1', at(10, 12), 600),
        reading('r2', at(11, 12), 570),
        reading('r3', at(12, 12), 720),
      ],
    })
    expect(r.untrackedMinutes).toBe(150) // Only 9:30 → 12:00 counts.
    expect(r.totalMinutes).toBe(720)
  })

  it('a backwards latest reading is still the playtime, never negative untracked', () => {
    const r = of({ clockReadings: [reading('r1', at(10, 12), 600), reading('r2', at(11, 12), 570)] })
    expect(r.totalMinutes).toBe(570)
    expect(r.untrackedMinutes).toBe(0)
  })
})

describe('playthroughPlaytime: session time after the latest reading', () => {
  it('adds a session ended without a reading to the last reading', () => {
    const r = of({
      sessions: [session('s', at(10, 18), at(10, 20))],
      clockReadings: [reading('r1', at(10, 18), 600, { sessionId: 's', source: 'sessionStart' })],
    })
    expect(r.minutesSinceLatestReading).toBe(120)
    expect(r.totalMinutes).toBe(720)
  })

  it('adds nothing when the latest reading was taken at the session end', () => {
    const r = of({
      sessions: [session('s', at(10, 18), at(10, 20))],
      clockReadings: [reading('r1', at(10, 20), 700, { sessionId: 's', source: 'sessionEnd' })],
    })
    expect(r.minutesSinceLatestReading).toBe(0)
    expect(r.totalMinutes).toBe(700)
  })

  it('with no readings at all, playtime is the session time', () => {
    const r = of({ sessions: [session('s1', at(10, 18), at(10, 20)), session('s2', at(11, 18), at(11, 19))] })
    expect(r.latestReadingMinutes).toBeNull()
    expect(r.totalMinutes).toBe(180)
    expect(r.sessionCount).toBe(2)
  })

  it('an open session counts up to now', () => {
    const r = of({
      sessions: [session('s', at(20, 10), null)],
      clockReadings: [reading('r1', at(20, 10), 600, { sessionId: 's', source: 'sessionStart' })],
    })
    expect(r.totalMinutes).toBe(720)
  })
})

describe('playthroughPlaytime: readings with no session and deleted records', () => {
  it('a reading with no session counts like any other', () => {
    const r = of({
      sessions: [session('s', at(10, 18), at(10, 20))],
      clockReadings: [
        reading('r1', at(10, 20), 700, { sessionId: 's', source: 'sessionEnd' }),
        reading('manual', at(12, 12), 900), // Played elsewhere.
      ],
    })
    expect(r.totalMinutes).toBe(900)
    expect(r.untrackedMinutes).toBe(200)
  })

  it('skips deleted readings and sessions', () => {
    const r = of({
      sessions: [session('gone', at(10, 18), at(10, 20), DELETED)],
      clockReadings: [reading('r1', at(10, 12), 100), reading('r2', at(12, 12), 999, DELETED)],
    })
    expect(r.totalMinutes).toBe(100)
    expect(r.sessionCount).toBe(0)
  })

  it('keeps a reading whose session was deleted (it now has no session)', () => {
    const r = of({
      sessions: [session('gone', at(10, 18), at(10, 20), DELETED)],
      clockReadings: [reading('r1', at(10, 20), 700, { sessionId: 'gone' })],
    })
    expect(r.totalMinutes).toBe(700)
  })

  it('ignores records of other playthroughs', () => {
    const r = of({
      sessions: [session('other', at(10, 18), at(10, 20), { playthroughId: 'q' })],
      clockReadings: [reading('other', at(10, 20), 700, { playthroughId: 'q' })],
    })
    expect(r.totalMinutes).toBe(0)
  })
})

describe('gamePlaytime', () => {
  // First run ended at 40:00; the replay's new save restarted at 0 and is at 5:00.
  const twoRuns = input({
    playthroughs: [playthrough('run1'), playthrough('run2'), playthrough('otherGame', 'h')],
    sessions: [
      session('s1', at(2, 18), at(2, 20), { playthroughId: 'run1' }),
      session('s2', at(15, 18), at(15, 20), { playthroughId: 'run2' }),
      session('s3', at(15, 18), at(15, 20), { playthroughId: 'otherGame' }),
    ],
    clockReadings: [
      reading('a1', at(2, 20), 2400, { playthroughId: 'run1' }),
      reading('b1', at(15, 18), 0, { playthroughId: 'run2' }),
      reading('b2', at(15, 20), 300, { playthroughId: 'run2' }),
      reading('c1', at(15, 20), 9999, { playthroughId: 'otherGame' }),
    ],
  })

  it('sums playthroughs, and a replay restarting at 0 is not "backwards"', () => {
    const g = gamePlaytime('g', twoRuns, NOW)
    expect(g.totalMinutes).toBe(2700)
    expect(g.sessionCount).toBe(2)
    expect(g.sessionMinutes).toBe(240)
    // run2: 0 → 5:00 in a 2 h session = 3 h untracked; run1 has one reading.
    expect(g.untrackedMinutes).toBe(180)
  })

  it('skips deleted playthroughs', () => {
    const withDeleted = { ...twoRuns, playthroughs: [playthrough('run1'), playthrough('run2', 'g', DELETED)] }
    expect(gamePlaytime('g', withDeleted, NOW).totalMinutes).toBe(2400)
  })

  it('is all zero for a game with no playthroughs', () => {
    expect(gamePlaytime('none', twoRuns, NOW)).toEqual({
      totalMinutes: 0,
      untrackedMinutes: 0,
      untimedCount: 0,
      sessionCount: 0,
      sessionMinutes: 0,
    })
  })
})

describe('sessionStartEstimate', () => {
  it('is the last reading plus session time since, in whole minutes', () => {
    const parts = input({
      sessions: [session('s', at(10, 18), at(10, 19, 30))],
      clockReadings: [reading('r1', at(10, 18), 600)],
    })
    expect(sessionStartEstimate('p', parts, NOW)).toBe(690)
  })

  it('does not add real days since the last reading', () => {
    // Last played 10 days before NOW; the estimate stays at the reading.
    const parts = input({ clockReadings: [reading('r1', at(10, 12), 600)] })
    expect(sessionStartEstimate('p', parts, NOW)).toBe(600)
  })

  it('rounds to whole minutes', () => {
    const parts = input({ sessions: [session('s', '2026-12-10T18:00:00.000Z', '2026-12-10T18:00:40.000Z')] })
    expect(sessionStartEstimate('p', parts, NOW)).toBe(1)
  })

  it('is 0 for a brand-new playthrough', () => {
    expect(sessionStartEstimate('p', input({}), NOW)).toBe(0)
  })
})

describe('sessions whose length nobody confirmed', () => {
  // Clock 10:00 at the end of day 10, then a session that closed by itself after 4h 10m.
  const last = reading('r', at(10, 22), 600)
  const guessed = (endState: Session['endState']) => session('s', at(11, 18), at(11, 22, 10), { endState })

  it('add no playtime while waiting or untimed, but still count as sessions', () => {
    for (const endState of ['unchecked', 'later', 'untimed'] as const) {
      expect(of({ sessions: [guessed(endState)], clockReadings: [last] })).toMatchObject({
        totalMinutes: 600, sessionMinutes: 0, sessionCount: 1, untimedCount: 1,
      })
    }
    expect(of({ sessions: [guessed('known')], clockReadings: [last] })).toMatchObject({ totalMinutes: 850, untimedCount: 0 })
  })

  it('stop being missing from the total at the next clock time, which counts the gap as untracked', () => {
    const next = reading('r2', at(12, 20), 700)
    expect(of({ sessions: [guessed('untimed')], clockReadings: [last, next] })).toMatchObject({
      totalMinutes: 700, untrackedMinutes: 100, sessionCount: 1, untimedCount: 0,
    })
  })

  it('are still missing with only the clock time taken at their start', () => {
    expect(of({ sessions: [guessed('untimed')], clockReadings: [reading('r', at(11, 18), 600)] }).untimedCount).toBe(1)
  })

  it('count in the total of the game, over all its runs', () => {
    const parts = input({
      playthroughs: [playthrough('p'), playthrough('p2')],
      sessions: [guessed('untimed'), { ...guessed('later'), id: 's2', playthroughId: 'p2' }],
    })
    expect(gamePlaytime('g', parts, NOW).untimedCount).toBe(2)
  })

  it('leave no estimate of the clock, since it moved by an unknown amount', () => {
    const parts = { sessions: [guessed('untimed')], clockReadings: [last] }
    expect(sessionStartEstimate('p', input(parts), NOW)).toBeNull()
    expect(sessionStartEstimate('p', input({ ...parts, clockReadings: [last, reading('r2', at(12, 20), 700)] }), NOW)).toBe(700)
  })
})
