// What a weekly check-in came to (P2.22): the last one on Home, every one in the
// game's history (P4a.6). See SPEC.md "Once a week".
//
// The in-game clock only counts up, so the play of a week is this check-in's
// clock time minus the one before. Nothing about a week is stored.
//
// - It counts from the check-in before. The very first one counts from the last
//   clock time there was; with none, it's only a starting point.
// - A missed check-in makes the span longer. It is never split over the weeks,
//   because nobody knows how.
// - A clock that went down (an older save) says nothing about play.

import { daysAgo, formatDay } from './dates'
import { formatPlaytime } from './homeDashboard'
import { byTakenAt } from './playtime'
import type { ClockReading, Id, Playthrough, Timestamp } from './types'

export interface WeeklyPlay {
  minutes: number
  /** e.g. "last week", "in 2 weeks", "since Fri, Jan 8". */
  span: string
}

/** From this many days on, the last check-in no longer says what last week was like. */
const STALE_FROM_DAYS = 7

export function weeklyPlay(
  gameId: Id,
  { playthroughs, clockReadings }: { playthroughs: readonly Playthrough[]; clockReadings: readonly ClockReading[] },
  now: Timestamp,
  timeZone?: string,
): WeeklyPlay | null {
  const runs = new Set(playthroughs.filter((p) => p.gameId === gameId && p.deletedAt === null).map((p) => p.id))
  const live = clockReadings.filter((r) => r.deletedAt === null && runs.has(r.playthroughId)).sort(byTakenAt)

  const last = live.findLast((r) => r.source === 'weekly')
  if (last === undefined || daysAgo(last.takenAt, now, timeZone) >= STALE_FROM_DAYS) return null
  const play = checkInPlay(last, live)
  if (play === null || play.minutes <= 0) return null
  return { minutes: play.minutes, span: spanText(play.since, last.takenAt, now, 'last week', timeZone) }
}

/**
 * What a check-in's clock time gained since the check-in before it, or, for the
 * first one, since the run's clock time before it. null = there is none.
 */
function checkInPlay(checkIn: ClockReading, readings: readonly ClockReading[]): { minutes: number; since: Timestamp } | null {
  const earlier = readings
    .filter((r) => r.playthroughId === checkIn.playthroughId && r.deletedAt === null && byTakenAt(r, checkIn) < 0)
    .sort(byTakenAt)
  const from = earlier.findLast((r) => r.source === 'weekly') ?? earlier.at(-1)
  return from === undefined ? null : { minutes: checkIn.inGameMinutes - from.inGameMinutes, since: from.takenAt }
}

/** A check-in of any age in a few words, e.g. "2h 10m in a week", "5h 10m in 2 weeks". */
export function checkInText(checkIn: ClockReading, readings: readonly ClockReading[], now: Timestamp, timeZone?: string): string {
  const play = checkInPlay(checkIn, readings)
  if (play === null) return 'Starting point'
  if (play.minutes <= 0) return play.minutes === 0 ? 'Not played' : 'Lower than last time'
  return `${formatPlaytime(play.minutes)} ${spanText(play.since, checkIn.takenAt, now, 'in a week', timeZone)}`
}

function spanText(from: Timestamp, to: Timestamp, now: Timestamp, oneWeek: string, timeZone?: string): string {
  const weeks = Math.round(daysAgo(from, to, timeZone) / 7)
  if (weeks === 0) return `since ${formatDay(from, now, timeZone)}`
  return weeks === 1 ? oneWeek : `in ${weeks} weeks`
}
