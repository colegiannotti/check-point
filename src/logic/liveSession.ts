// The "Session live" strip on Home (P2.9): what it shows while a session runs,
// and when it next needs redrawing. See SPEC.md "Home screen detail".
//
// It shows for the session the End button would end (quickActions), so the
// strip and the button can't disagree. It counts whole minutes, so it redraws
// once a minute, when the count changes, rather than every second.

import { currentGameId, type CurrentGameInput } from './currentGame'
import { sessionDurationMinutes, sessionStartEstimate } from './playtime'
import { quickActions } from './quickActions'
import type { Timestamp } from './types'

const MINUTE_MS = 60_000

export interface LiveSessionInput extends CurrentGameInput {
  sessionMaxMinutes: number
}

export interface LiveSession {
  /** The session's game, only when it isn't the current game (another one is pinned). */
  otherGameTitle: string | null
  /** Whole minutes since the start, rounded down. */
  elapsedMinutes: number
  /** What the in-game clock should read by now, in whole minutes. null after an untimed session. */
  estimateMinutes: number | null
}

/** The running session for the strip, or null when none is open. */
export function liveSession(input: LiveSessionInput, now: Timestamp): LiveSession | null {
  const gameId = currentGameId(input)
  const action = quickActions({ ...input, currentGameId: gameId }, now).session
  if (action.kind !== 'end') return null
  const session = input.sessions.find((s) => s.id === action.sessionId)
  if (session === undefined) return null
  const playthrough = input.playthroughs.find((p) => p.id === session.playthroughId)
  const game = input.games.find((g) => g.id === playthrough?.gameId)
  return {
    otherGameTitle: game === undefined || game.id === gameId ? null : game.title,
    elapsedMinutes: Math.floor(sessionDurationMinutes(session, now)),
    estimateMinutes: sessionStartEstimate(session.playthroughId, input, now),
  }
}

/** Milliseconds until the whole-minute count since `since` next goes up (1 to 60,000). */
export function msToNextMinute(since: Timestamp, now: Timestamp): number {
  const elapsed = Date.parse(now) - Date.parse(since)
  // ((x % n) + n) % n: JavaScript's % is negative for a clock before the start.
  return MINUTE_MS - (((elapsed % MINUTE_MS) + MINUTE_MS) % MINUTE_MS)
}

/** Time of day for display, e.g. "9:42 PM". Local time unless a zone is given. */
export function formatTimeOfDay(time: Timestamp, timeZone?: string): string {
  return (
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone })
      .format(new Date(time))
      // Some engines put a narrow no-break space before AM/PM.
      .replace(/\u202f/g, ' ')
  )
}
