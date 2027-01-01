// Playtime: how long I've played, computed from clock readings and sessions.
// See SPEC.md "Sessions and playtime" and "Computed, never stored".
//
// Everything here is per playthrough, because an in-game clock belongs to one
// save: a replay starts a new clock at 0:00. A game's numbers are the sum of
// its playthroughs' numbers, so a second run restarting at 0 never looks like
// the clock went backwards.
//
// Playtime of a playthrough = its latest clock reading (by time taken), or 0 if
// it has none, plus the recorded session time after that reading. The second
// part covers a session I ended without entering a clock reading, and a run I
// only ever tracked with sessions. The same number prefills the clock reading
// when a session starts.
//
// Estimated untracked playtime = for each pair of consecutive readings, the
// in-game time gained between them minus the session time recorded between
// them, never below 0. That's play I forgot to record. If the clock went
// backwards (reloaded an old save, typo), that gap adds 0.
//
// Session time:
//   - A session whose length nobody confirmed (endState not 'known') adds none:
//     its end time is a guess. It still counts as a session, and as "untimed"
//     until the next clock reading, which makes the total right again.
//   - An open session runs until `now`, which the caller passes in (no
//     Date.now() here, so tests are deterministic).
//   - Overlapping sessions (only possible after editing times) are merged
//     first, so no minute is counted twice.
//   - Minutes are decimals; the screen decides how to round.
//
// Deleted records are skipped. A clock reading whose session was deleted still
// counts: deleting a session keeps its readings, which then have no session.
// All functions take arrays, not the database: the UI loads the records through
// src/data and passes them in.

import type { ClockReading, Id, Playthrough, Session, Timestamp } from './types'

export interface PlaytimeInput {
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  clockReadings: readonly ClockReading[]
}

export interface PlaytimeSummary {
  /** Total playtime in minutes: latest reading (or 0) + session time after it. */
  totalMinutes: number
  /** Estimated play that no recorded session covers, in minutes. */
  untrackedMinutes: number
  /** Sessions of unknown length since the latest reading: play the total is missing. */
  untimedCount: number
  /** Number of sessions (an open one included). */
  sessionCount: number
  /** Real time in recorded sessions, in minutes (overlaps counted once). */
  sessionMinutes: number
}

export interface PlaythroughPlaytime extends PlaytimeSummary {
  /** The latest clock reading's in-game minutes, or null if there is none. */
  latestReadingMinutes: number | null
  /** Recorded session time after the latest reading (all of it if none). */
  minutesSinceLatestReading: number
}

const MS_PER_MINUTE = 60_000

/** Real duration of one session in minutes; an open session runs until `now`. */
export function sessionDurationMinutes(session: Session, now: Timestamp): number {
  const end = session.endedAt ?? now
  return Math.max(0, Date.parse(end) - Date.parse(session.startedAt)) / MS_PER_MINUTE
}

/** Playtime numbers for one playthrough. */
export function playthroughPlaytime(
  playthroughId: Id,
  input: PlaytimeInput,
  now: Timestamp,
): PlaythroughPlaytime {
  const sessions = input.sessions.filter(
    (s) => s.playthroughId === playthroughId && s.deletedAt === null,
  )
  const readings = input.clockReadings
    .filter((r) => r.playthroughId === playthroughId && r.deletedAt === null)
    .sort(byTakenAt)
  const intervals = mergeIntervals(sessions.filter((s) => s.endState === 'known').map((s) => toInterval(s, now)))

  const latest = readings.at(-1) ?? null
  const minutesSinceLatestReading =
    msInside(intervals, latest ? Date.parse(latest.takenAt) : -Infinity, Infinity) /
    MS_PER_MINUTE

  let untrackedMinutes = 0
  for (let i = 1; i < readings.length; i++) {
    const before = readings[i - 1]
    const after = readings[i]
    const gained = after.inGameMinutes - before.inGameMinutes
    if (gained <= 0) continue // Clock went backwards or stood still.
    const recorded =
      msInside(intervals, Date.parse(before.takenAt), Date.parse(after.takenAt)) /
      MS_PER_MINUTE
    untrackedMinutes += Math.max(0, gained - recorded)
  }

  const latestReadingMinutes = latest?.inGameMinutes ?? null
  return {
    latestReadingMinutes,
    minutesSinceLatestReading,
    totalMinutes: (latestReadingMinutes ?? 0) + minutesSinceLatestReading,
    untrackedMinutes,
    untimedCount: sessions.filter(
      (s) => s.endState !== 'known' && (latest === null || Date.parse(s.startedAt) >= Date.parse(latest.takenAt)),
    ).length,
    sessionCount: sessions.length,
    sessionMinutes: msInside(intervals, -Infinity, Infinity) / MS_PER_MINUTE,
  }
}

/** A game's numbers: the sum over its (non-deleted) playthroughs. */
export function gamePlaytime(gameId: Id, input: PlaytimeInput, now: Timestamp): PlaytimeSummary {
  const total: PlaytimeSummary = {
    totalMinutes: 0,
    untrackedMinutes: 0,
    untimedCount: 0,
    sessionCount: 0,
    sessionMinutes: 0,
  }
  for (const p of input.playthroughs) {
    if (p.gameId !== gameId || p.deletedAt !== null) continue
    const one = playthroughPlaytime(p.id, input, now)
    total.totalMinutes += one.totalMinutes
    total.untrackedMinutes += one.untrackedMinutes
    total.untimedCount += one.untimedCount
    total.sessionCount += one.sessionCount
    total.sessionMinutes += one.sessionMinutes
  }
  return total
}

/**
 * The clock reading to prefill when a session starts on this playthrough, in
 * whole minutes (clock readings are whole minutes). It's the playthrough's
 * playtime: last reading + recorded session time since. Not "+ real time since
 * the reading": that would add days of not playing. null after an untimed
 * session: the clock has moved on by an amount nobody knows.
 */
export function sessionStartEstimate(
  playthroughId: Id,
  input: PlaytimeInput,
  now: Timestamp,
): number | null {
  const { totalMinutes, untimedCount } = playthroughPlaytime(playthroughId, input, now)
  return untimedCount > 0 ? null : Math.round(totalMinutes)
}

/**
 * What the clock gained since the run's clock time before this one. null = this
 * is the run's first. `readings` may hold other runs' and deleted ones.
 */
export function clockGain(reading: ClockReading, readings: readonly ClockReading[]): number | null {
  const before = readings
    .filter((r) => r.playthroughId === reading.playthroughId && r.deletedAt === null && byTakenAt(r, reading) < 0)
    .sort(byTakenAt)
    .at(-1)
  return before === undefined ? null : reading.inGameMinutes - before.inGameMinutes
}

/** A weekly check-in's first clock time of a run only says where the clock stood, not that I played. */
export function isStartingPoint(reading: ClockReading, readings: readonly ClockReading[]): boolean {
  return reading.source === 'weekly' && clockGain(reading, readings) === null
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A time span in epoch milliseconds, start <= end. */
type Interval = readonly [start: number, end: number]

function toInterval(session: Session, now: Timestamp): Interval {
  const start = Date.parse(session.startedAt)
  const end = Date.parse(session.endedAt ?? now)
  return [start, Math.max(start, end)]
}

/** Sort and join overlapping or touching spans, so overlaps count once. */
function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const [start, end] of sorted) {
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}

/** Milliseconds of the (merged) spans that fall between `from` and `to`. */
function msInside(intervals: readonly Interval[], from: number, to: number): number {
  let ms = 0
  for (const [start, end] of intervals) {
    ms += Math.max(0, Math.min(end, to) - Math.max(start, from))
  }
  return ms
}

/** Oldest first; ties by createdAt, then id, so the order never flips at random. */
export function byTakenAt(a: ClockReading, b: ClockReading): number {
  return (
    compare(a.takenAt, b.takenAt) || compare(a.createdAt, b.createdAt) || compare(a.id, b.id)
  )
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
