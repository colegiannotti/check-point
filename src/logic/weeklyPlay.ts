// How much I played by the last weekly check-in (P2.22). See SPEC.md "Once a week".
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
  const earlier = live.slice(0, live.indexOf(last)).filter((r) => r.playthroughId === last.playthroughId)
  const from = earlier.findLast((r) => r.source === 'weekly') ?? earlier.at(-1)
  if (from === undefined) return null
  const minutes = last.inGameMinutes - from.inGameMinutes
  return minutes > 0 ? { minutes, span: spanText(from.takenAt, last.takenAt, now, timeZone) } : null
}

function spanText(from: Timestamp, to: Timestamp, now: Timestamp, timeZone?: string): string {
  const weeks = Math.round(daysAgo(from, to, timeZone) / 7)
  if (weeks === 0) return `since ${formatDay(from, now, timeZone)}`
  return weeks === 1 ? 'last week' : `in ${weeks} weeks`
}
