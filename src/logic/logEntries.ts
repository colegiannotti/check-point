// Log entry rules: where a new note attaches, editing its session, and how a
// note reads when its session was deleted. See SPEC.md "Log entries".
//
// The rules, in plain terms:
// - A new note goes to a game (the current game, unless the caller names one).
// - It attaches to that game's open session if there is one. "Open" means
//   live, not ended, and not past its auto-close deadline (a session past the
//   deadline is about to be closed at an earlier time than the note, so it
//   isn't really open any more).
// - A note finished later (a draft) goes by when it was started: it attaches to
//   the session that was running then, even if that session has ended since.
// - An open session on a *different* game (another game is pinned) is left
//   alone: the note gets no session rather than the wrong game's session.
// - Without a session, the note attaches to the game's open playthrough if it
//   has one, else to no playthrough. Saving a note never starts a session.
// - Text is trimmed at both ends (dictation often adds a trailing space), and
//   blank text is refused.
// - Editing the session also sets the playthrough to that session's, so the
//   two links always agree. A session from another game is refused.
// - Only a next-session note can be marked done. Changing a note's type clears
//   the mark, since it was about the next step the note no longer is.
// - A note whose session was deleted reads as "no session" (entrySessionId).
//
// Functions take records and the current time as parameters and return the
// values to store; src/data reads and writes the database.

import { isOver } from './runs'
import { isPastAutoClose } from './sessions'
import type { Id, LogEntry, LogEntryType, Playthrough, Session, Timestamp } from './types'

/** Where a new entry attaches. Exactly the link fields of a LogEntry. */
export interface EntryTarget {
  gameId: Id
  playthroughId: Id | null
  sessionId: Id | null
}

export interface EntryTargetInput {
  gameId: Id
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  /** When the note was started: now, or earlier for a draft. */
  now: Timestamp
  /** The session max setting, in minutes (decides whether an open session is past its deadline). */
  maxMinutes: number
}

/**
 * The game's ongoing playthrough: live and not over. Normally zero or one;
 * if there are several, the latest started wins (ties: lowest id).
 */
export function openPlaythrough(gameId: Id, playthroughs: readonly Playthrough[]): Playthrough | null {
  let best: Playthrough | null = null
  for (const p of playthroughs) {
    if (p.gameId !== gameId || p.deletedAt !== null || isOver(p)) continue
    if (
      best === null ||
      (p.startedAt ?? '') > (best.startedAt ?? '') || // ISO strings compare as text; unknown = oldest
      (p.startedAt === best.startedAt && p.id < best.id)
    ) {
      best = p
    }
  }
  return best
}

/** The links for a new entry on `gameId`: its session running at `now` if any, else its open playthrough if any. */
export function planEntryTarget(input: EntryTargetInput): EntryTarget {
  const { gameId, playthroughs, sessions, now, maxMinutes } = input
  const livePlaythroughs = new Map(
    playthroughs.filter((p) => p.deletedAt === null).map((p) => [p.id, p] as const),
  )

  const time = Date.parse(now)
  const session = sessions.find(
    (s) =>
      s.deletedAt === null &&
      Date.parse(s.startedAt) <= time &&
      (s.endedAt === null ? !isPastAutoClose(s, now, maxMinutes) : Date.parse(s.endedAt) > time) &&
      livePlaythroughs.get(s.playthroughId)?.gameId === gameId,
  )
  if (session) return { gameId, playthroughId: session.playthroughId, sessionId: session.id }

  return { gameId, playthroughId: openPlaythrough(gameId, playthroughs)?.id ?? null, sessionId: null }
}

/** Entry text as stored: trimmed at both ends. Throws on blank text. */
export function cleanEntryText(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '') throw new Error('entry text is blank')
  return trimmed
}

/**
 * The link changes for moving an entry to another session, or to none.
 * null → no session; the playthrough stays (the note still belongs to that run).
 * A session → that session and its playthrough. Throws if the session is
 * missing, deleted, or on another game.
 */
export function planEntrySessionChange(
  entry: LogEntry,
  sessionId: Id | null,
  sessions: readonly Session[],
  playthroughs: readonly Playthrough[],
): Pick<EntryTarget, 'playthroughId' | 'sessionId'> {
  if (sessionId === null) return { playthroughId: entry.playthroughId, sessionId: null }

  const session = sessions.find((s) => s.id === sessionId && s.deletedAt === null)
  if (!session) throw new Error(`session ${sessionId} doesn't exist or is deleted`)
  const playthrough = playthroughs.find((p) => p.id === session.playthroughId && p.deletedAt === null)
  if (!playthrough) throw new Error(`session ${sessionId}'s playthrough doesn't exist or is deleted`)
  if (playthrough.gameId !== entry.gameId) {
    throw new Error(`session ${sessionId} belongs to game ${playthrough.gameId}, not ${entry.gameId}`)
  }
  return { playthroughId: session.playthroughId, sessionId }
}

/** The doneAt to store for marking a note done at `now`, or not done. Throws unless it's a next-session note. */
export function planEntryDone(entry: LogEntry, done: boolean, now: Timestamp): Pick<LogEntry, 'doneAt'> {
  if (entry.type !== 'nextSessionNote') throw new Error(`entry ${entry.id} isn't a next-session note`)
  return { doneAt: done ? now : null }
}

/** The changes for giving a note this type: a different type also clears the done mark. */
export function planEntryTypeChange(entry: LogEntry, type: LogEntryType | null): Partial<Pick<LogEntry, 'type' | 'doneAt'>> {
  return type === entry.type ? {} : { type, doneAt: null }
}

/**
 * The session an entry reads as belonging to: its sessionId, or null when it
 * has none or that session was deleted (shown as "no session").
 */
export function entrySessionId(entry: LogEntry, sessions: readonly Session[]): Id | null {
  if (entry.sessionId === null) return null
  const session = sessions.find((s) => s.id === entry.sessionId)
  return session && session.deletedAt === null ? session.id : null
}
