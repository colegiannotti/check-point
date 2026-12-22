// The session pop-ups (P2.10): "Are you still playing?" and "check this
// auto-closed session". See SPEC.md "Sessions and playtime".
//
// - From the session max until the auto-close time, an open session asks
//   "Are you still playing?". It comes first, because only it runs out.
// - After that the app closes the session (repos.sessions.autoCloseOverdue)
//   with a guessed end time and autoClosed = true, which means "nobody has
//   checked this end time yet". It keeps asking to be checked, even after the
//   app was killed, until reviewAutoClose clears the flag.
// - No estimate is offered for the clock when checking: it would count hours I
//   may not have played, and saving it would lock in a wrong playtime.

import type { EntryScreenGame } from './entryForm'
import { playthroughPlaytime } from './playtime'
import { autoCloseEndTime, isOverdue, isPastAutoClose, nextPromptAt, openSessions } from './sessions'
import type { ClockReading, Game, Id, Playthrough, Session, Timestamp } from './types'

const MINUTE_MS = 60_000
/** Longest single wait. Browser timers over about 24.8 days fire at once instead. */
const MAX_WAIT_MS = 24 * 60 * MINUTE_MS

export interface SessionPromptInput {
  games: readonly Game[]
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  clockReadings: readonly ClockReading[]
  sessionMaxMinutes: number
}

export interface StillPlayingPrompt {
  kind: 'stillPlaying'
  sessionId: Id
  game: EntryScreenGame
  /** How long the session has run (decimal minutes). */
  sessionMinutes: number
  /** With no answer by then, the session auto-closes at this time. */
  closesAt: Timestamp
}

export interface ReviewPrompt {
  kind: 'review'
  sessionId: Id
  game: EntryScreenGame
  startedAt: Timestamp
  /** The guessed end time. */
  endedAt: Timestamp
  /** The playthrough's last clock reading, or null if there is none. */
  latestReadingMinutes: number | null
}

export type SessionPrompt = StillPlayingPrompt | ReviewPrompt

/** The pop-up to show at `now`, or null. One at a time; unchecked sessions newest first. */
export function sessionPrompt(input: SessionPromptInput, now: Timestamp): SessionPrompt | null {
  const { sessions, sessionMaxMinutes: max } = input
  const due = openSessions(sessions).find((s) => isOverdue(s, now, max) && !isPastAutoClose(s, now, max))
  const dueGame = due && sessionGame(due, input)
  if (due && dueGame) {
    return {
      kind: 'stillPlaying',
      sessionId: due.id,
      game: dueGame,
      sessionMinutes: (Date.parse(now) - Date.parse(due.startedAt)) / MINUTE_MS,
      closesAt: autoCloseEndTime(due, max),
    }
  }

  const unchecked = sessions
    .filter((s) => s.deletedAt === null && s.autoClosed && s.endedAt !== null)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
  for (const session of unchecked) {
    const game = sessionGame(session, input)
    if (game === null || session.endedAt === null) continue
    return {
      kind: 'review',
      sessionId: session.id,
      game,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      latestReadingMinutes: playthroughPlaytime(session.playthroughId, input, now).latestReadingMinutes,
    }
  }
  return null
}

function sessionGame(session: Session, { games, playthroughs }: SessionPromptInput): EntryScreenGame | null {
  const playthrough = playthroughs.find((p) => p.id === session.playthroughId)
  const game = games.find((g) => g.id === playthrough?.gameId)
  return game === undefined ? null : { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl }
}

/**
 * Milliseconds until an open session next needs looking at: its prompt coming
 * due, then its auto-close time. null = nothing to wait for. At most a day, so
 * the caller checks again then.
 */
export function msToNextSessionCheck(
  sessions: readonly Session[],
  now: Timestamp,
  maxMinutes: number,
): number | null {
  const waits = openSessions(sessions)
    .flatMap((s) => [nextPromptAt(s, maxMinutes), autoCloseEndTime(s, maxMinutes)])
    .map((time) => Date.parse(time) - Date.parse(now))
    .filter((ms) => ms > 0)
  return waits.length === 0 ? null : Math.min(...waits, MAX_WAIT_MS)
}

/** A time as a datetime-local box holds it: local time to the minute, e.g. "2026-12-22T01:10". */
export function localInputValue(time: Timestamp): string {
  const d = new Date(time)
  const pad = (n: number, length = 2) => String(n).padStart(length, '0')
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export type ReviewEnd = { endedAt: Timestamp } | { problem: 'missing' | 'beforeStart' | 'future' }

/**
 * The end time typed when checking an auto-closed session. The box has no
 * seconds, so the untouched value keeps the exact stored end, and the start's
 * own minute counts as the start rather than as just before it.
 */
export function parseReviewEnd(
  session: { startedAt: Timestamp; endedAt: Timestamp },
  value: string,
  now: Timestamp,
): ReviewEnd {
  if (value === localInputValue(session.endedAt)) return { endedAt: session.endedAt }
  if (value === localInputValue(session.startedAt)) return { endedAt: session.startedAt }
  // No zone in the text, so Date reads it as local time.
  const ms = new Date(value).getTime()
  if (Number.isNaN(ms)) return { problem: 'missing' }
  if (ms < Date.parse(session.startedAt)) return { problem: 'beforeStart' }
  if (ms > Date.parse(now)) return { problem: 'future' }
  return { endedAt: new Date(ms).toISOString() }
}
