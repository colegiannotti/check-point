// Home dashboard: what the top half of Home shows for the current game.
// See SPEC.md "Home screen detail".
//
// Built on the existing rules so Home can't disagree with the rest of the app:
// - which game: currentGameId (pin, else latest activity, else null = empty state),
// - playtime and session count: gamePlaytime (latest reading + session time after).
//
// Entries (deleted ones skipped, newest by loggedAt, ties → lower id):
// - nextSessionNote: the newest entry of type "next-session note".
// - latestEntry: the newest entry that isn't that note, so one entry is never
//   shown twice (Cole OK'd, P2.3).
//
// Values that may be missing (cover art, trophy %, entries) stay null; the
// screen hides those rows rather than showing blanks.

import { currentGameId, type CurrentGameInput } from './currentGame'
import { gamePlaytime, type PlaytimeInput } from './playtime'
import type { Id, LogEntry, Timestamp } from './types'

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
  latestEntry: LogEntry | null
  nextSessionNote: LogEntry | null
}

/** The dashboard for the current game, or null when Home shows the empty state. */
export function homeDashboard(input: HomeDashboardInput, now: Timestamp): HomeDashboard | null {
  const gameId = currentGameId(input)
  const game = input.games.find((g) => g.id === gameId)
  if (gameId === null || game === undefined) return null

  const entries = input.entries
    .filter((e) => e.gameId === gameId && e.deletedAt === null)
    .sort(newestFirst)
  const nextSessionNote = entries.find((e) => e.type === 'nextSessionNote') ?? null
  const latestEntry = entries.find((e) => e !== nextSessionNote) ?? null

  const playtime = gamePlaytime(gameId, input, now)
  return {
    gameId,
    title: game.title,
    coverArtUrl: game.coverArtUrl,
    trophyProgressPercent: game.trophyProgressPercent,
    totalMinutes: playtime.totalMinutes,
    untimedCount: playtime.untimedCount,
    sessionCount: playtime.sessionCount,
    latestEntry,
    nextSessionNote,
  }
}

/** Newest loggedAt first (ISO strings compare as text); ties → lower id first. */
function newestFirst(a: LogEntry, b: LogEntry): number {
  if (a.loggedAt !== b.loggedAt) return a.loggedAt > b.loggedAt ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Playtime for display: rounded to whole minutes, e.g. 505 → "8h 25m", 45 → "45m". */
export function formatPlaytime(minutes: number): string {
  const whole = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes) : 0
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  return hours === 0 ? `${rest}m` : `${hours}h ${rest}m`
}
