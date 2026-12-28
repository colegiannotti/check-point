// The session pop-ups (P2.10): "Are you still playing?" and "check when this
// session ended". See SPEC.md "Sessions and playtime".
//
// - From the session max until the auto-close time, an open session asks
//   "Are you still playing?". It comes first, because only it runs out.
// - After that the app closes the session (repos.sessions.autoCloseOverdue)
//   with a guessed end time and autoClosed = true, which means "nobody has
//   checked this end time yet". It keeps asking to be checked, even after the
//   app was killed, until reviewAutoClose clears the flag.
// - Checking asks for the in-game clock, not the end time: I can read the clock
//   off the save, but I won't remember when I stopped. End time = start + what
//   the clock gained. If the clock can't tell, it asks how long I played.
// - No estimate is offered for the clock when checking: it would count hours I
//   may not have played, and saving it would lock in a wrong playtime.

import type { EntryScreenGame } from './entryForm'
import { playthroughPlaytime, sessionStartEstimate } from './playtime'
import { autoCloseEndTime, isOverdue, isPastAutoClose, nextPromptAt, openSessions } from './sessions'
import type { ClockReading, Game, Id, Playthrough, Session, Timestamp } from './types'

const MINUTE_MS = 60_000
/** Longest single wait. Browser timers over about 24.8 days fire at once instead. */
const MAX_WAIT_MS = 24 * 60 * MINUTE_MS
/** How far the clock may run ahead of real time: rounding, and a start clock typed a bit late. */
export const CLOCK_SLACK_MINUTES = 5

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
  /** The unchecked end time. */
  endedAt: Timestamp
  /**
   * The in-game clock when the session started: the reading taken then, or else
   * an estimate from the last one before it. null = none to go by.
   */
  clockAtStart: { minutes: number; estimated: boolean } | null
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
      clockAtStart: clockAtStart(session, input),
    }
  }
  return null
}

/** What the in-game clock said when a session started, going by what was known then. */
export function clockAtStart(session: Session, input: SessionPromptInput): ReviewPrompt['clockAtStart'] {
  const own = input.clockReadings.find(
    (r) => r.deletedAt === null && r.sessionId === session.id && r.source === 'sessionStart',
  )
  if (own !== undefined) return { minutes: own.inGameMinutes, estimated: false }

  const start = Date.parse(session.startedAt)
  const before = {
    ...input,
    sessions: input.sessions.filter((s) => Date.parse(s.startedAt) < start),
    clockReadings: input.clockReadings.filter((r) => Date.parse(r.takenAt) <= start),
  }
  const { latestReadingMinutes } = playthroughPlaytime(session.playthroughId, before, session.startedAt)
  if (latestReadingMinutes === null) return null
  return { minutes: sessionStartEstimate(session.playthroughId, before, session.startedAt), estimated: true }
}

/** The game a session belongs to, through its playthrough. */
export function sessionGame(
  session: Session,
  { games, playthroughs }: Pick<SessionPromptInput, 'games' | 'playthroughs'>,
): EntryScreenGame | null {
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

export interface Played {
  /** Whole minutes. */
  playedMinutes: number
  endedAt: Timestamp
}

/** Why the clock alone can't say how long I played, so the pop-up asks. */
export type NeedsLength = 'noStart' | 'lower' | 'tooLong'

/**
 * How long I played, from what the in-game clock says now: the time it gained
 * since the session started. That can't work with no clock time at the start,
 * a lower one now (an older save), or a gain bigger than the time that has
 * passed (played on without recording it).
 */
export function playedFromClock(
  prompt: Pick<ReviewPrompt, 'startedAt' | 'clockAtStart'>,
  clockMinutes: number,
  now: Timestamp,
): Played | { needsLength: NeedsLength } {
  if (prompt.clockAtStart === null) return { needsLength: 'noStart' }
  const gained = clockMinutes - prompt.clockAtStart.minutes
  if (gained < 0) return { needsLength: 'lower' }
  const possible = minutesSince(prompt.startedAt, now)
  if (gained > possible + CLOCK_SLACK_MINUTES) return { needsLength: 'tooLong' }
  return endAfter(prompt.startedAt, Math.min(gained, possible))
}

/** The end time from how long I say I played, or null if that's more time than has passed. */
export function playedFromLength(
  { startedAt }: Pick<ReviewPrompt, 'startedAt'>,
  lengthMinutes: number,
  now: Timestamp,
): Played | null {
  return lengthMinutes > minutesSince(startedAt, now) ? null : endAfter(startedAt, lengthMinutes)
}

/** Whole minutes, rounded down. */
function minutesSince(start: Timestamp, now: Timestamp): number {
  return Math.floor((Date.parse(now) - Date.parse(start)) / MINUTE_MS)
}

function endAfter(start: Timestamp, playedMinutes: number): Played {
  return { playedMinutes, endedAt: new Date(Date.parse(start) + playedMinutes * MINUTE_MS).toISOString() }
}
