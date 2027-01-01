// When a game was last played (P2.18). See SPEC.md "Home screen detail".
//
// Playing means a session or a clock time. A note isn't playing: I can write
// one on the couch. A session counts by its end, or by its start when the end
// is only a guess. A weekly check-in's starting point isn't playing, and neither
// are the hours I typed for a run from before the game was in the app. Records of
// a deleted playthrough are skipped.

import { daysAgo } from './dates'
import { isStartingPoint } from './playtime'
import { addedAfterwards } from './runs'
import type { ClockReading, Id, Playthrough, Session, Timestamp } from './types'

export interface LastPlayedInput {
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  clockReadings: readonly ClockReading[]
}

/** Home says when I last played from this many days on. */
export const LAST_PLAYED_FROM_DAYS = 7

/** Calendar days since the game was last played; null = never, or a session is running. */
export function lastPlayedDaysAgo(gameId: Id, input: LastPlayedInput, now: Timestamp, timeZone?: string): number | null {
  const runs = new Set(input.playthroughs.filter((p) => p.gameId === gameId && p.deletedAt === null && !addedAfterwards(p)).map((p) => p.id))
  const isLive = (r: Session | ClockReading) => r.deletedAt === null && runs.has(r.playthroughId)

  const times: Timestamp[] = input.clockReadings
    .filter((r) => isLive(r) && !isStartingPoint(r, input.clockReadings))
    .map((r) => r.takenAt)
  for (const s of input.sessions.filter(isLive)) {
    if (s.endedAt === null) return null
    times.push(s.endState === 'known' ? s.endedAt : s.startedAt)
  }
  if (times.length === 0) return null
  const latest = times.reduce((a, b) => (a > b ? a : b)) // ISO strings compare as text.
  return daysAgo(latest, now, timeZone)
}
