// Home dashboard: what the top half of Home shows for the current game.
// See SPEC.md "Home screen detail".
//
// Built on the existing rules so Home can't disagree with the rest of the app:
// - which game: currentGameId (pin, else latest activity, else null = empty state),
// - playtime and session count: gamePlaytime (latest reading + session time after),
// - which notes: homeNotes (the next step on top, then the last two others),
// - when I last played: lastPlayedDaysAgo.
//
// Values that may be missing (cover art, trophy %, notes) stay null or empty;
// the screen hides those rows rather than showing blanks.

import { currentGameId, type CurrentGameInput } from './currentGame'
import { daysAgo, formatAgo, formatDay } from './dates'
import { LAST_PLAYED_FROM_DAYS, lastPlayedDaysAgo } from './lastPlayed'
import { homeNotes } from './notes'
import { gamePlaytime, type PlaytimeInput } from './playtime'
import type { Id, Timestamp } from './types'
import { weeklyPlay, type WeeklyPlay } from './weeklyPlay'

export type HomeDashboardInput = CurrentGameInput & PlaytimeInput

export interface HomeDashboard {
  gameId: Id
  title: string
  /** null = no cover yet; the screen shows a lettered tile. */
  coverArtUrl: string | null
  /** null = not entered; the screen hides the row. */
  trophyProgressPercent: number | null
  /** Total playtime in minutes (decimal; format with formatPlaytime). */
  totalMinutes: number
  /** Sessions of unknown length that totalMinutes is missing. */
  untimedCount: number
  sessionCount: number
  /** What the last weekly check-in came to; null = none, or it's a week old. */
  week: WeeklyPlay | null
  /** e.g. "3 weeks ago"; null = less than a week ago, never, or playing right now. */
  lastPlayed: string | null
  /** The next step, with its age, e.g. "yesterday". null = none, or it's done. */
  leftOff: { id: Id; text: string; ago: string } | null
  /** The last two other notes, newest first, with their day, e.g. "Sun, Dec 27". */
  recentNotes: { id: Id; text: string; day: string }[]
  /** All of the game's notes. */
  noteCount: number
}

/**
 * The dashboard for the current game, or null when Home shows the empty state.
 * timeZone defaults to the device's own; tests pass one.
 */
export function homeDashboard(input: HomeDashboardInput, now: Timestamp, timeZone?: string): HomeDashboard | null {
  const gameId = currentGameId(input)
  const game = input.games.find((g) => g.id === gameId)
  if (gameId === null || game === undefined) return null

  const { leftOff, recent, count } = homeNotes(gameId, input.entries)
  const lastPlayed = lastPlayedDaysAgo(gameId, input, now, timeZone)
  const playtime = gamePlaytime(gameId, input, now)
  return {
    gameId,
    title: game.title,
    coverArtUrl: game.coverArtUrl,
    trophyProgressPercent: game.trophyProgressPercent,
    totalMinutes: playtime.totalMinutes,
    untimedCount: playtime.untimedCount,
    sessionCount: playtime.sessionCount,
    week: weeklyPlay(gameId, input, now, timeZone),
    lastPlayed: lastPlayed !== null && lastPlayed >= LAST_PLAYED_FROM_DAYS ? formatAgo(lastPlayed) : null,
    leftOff: leftOff && { id: leftOff.id, text: leftOff.text, ago: formatAgo(daysAgo(leftOff.loggedAt, now, timeZone)) },
    recentNotes: recent.map((n) => ({ id: n.id, text: n.text, day: formatDay(n.loggedAt, now, timeZone) })),
    noteCount: count,
  }
}

/** Playtime for display: rounded to whole minutes, e.g. 505 → "8h 25m", 45 → "45m". */
export function formatPlaytime(minutes: number): string {
  const whole = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  return hours === 0 ? `${rest}m` : `${hours}h ${rest}m`
}
