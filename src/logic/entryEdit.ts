// Edit Entry screen rules (P2.7). See SPEC.md "Quick capture".
//
// - The session picker offers every live session of the entry's game, newest
//   first, whichever playthrough it belongs to. A session of another game is
//   never offered (the data layer would refuse it).
// - Only the fields that changed are saved, and Save stays off until something
//   did, so "Changes saved" is always true.
// - loggedAt never changes: fixing an old note doesn't make it the newest.

import { formatPlaytime } from './homeDashboard'
import { entrySessionId } from './logEntries'
import type { Id, LogEntry, LogEntryType, Playthrough, Session, Timestamp } from './types'

/** The sessions an entry of this game can move to, newest first (ties → lower id). */
export function entrySessionOptions(
  gameId: Id,
  sessions: readonly Session[],
  playthroughs: readonly Playthrough[],
): Session[] {
  const runs = new Set(playthroughs.filter((p) => p.gameId === gameId && p.deletedAt === null).map((p) => p.id))
  return sessions
    .filter((s) => s.deletedAt === null && runs.has(s.playthroughId))
    .sort((a, b) => {
      if (a.startedAt !== b.startedAt) return a.startedAt > b.startedAt ? -1 : 1
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
    })
}

/**
 * A session in the picker, e.g. "Sun, Dec 20, 8:30 PM · 1h 20m", or "untimed"
 * when its length is only a guess. The year shows
 * only when it isn't the current one. timeZone defaults to the device's own;
 * tests pass one so they give the same answer everywhere.
 */
export function sessionLabel(session: Session, now: Timestamp, timeZone?: string): string {
  const start = new Date(session.startedAt)
  const length =
    session.endedAt === null
      ? 'in progress'
      : session.endState !== 'known'
        ? 'untimed'
        : formatPlaytime((Date.parse(session.endedAt) - start.getTime()) / 60_000)
  return `${formatDayTime(session.startedAt, now, timeZone)} · ${length}`
}

/** Day and time for display, e.g. "Sun, Dec 20, 8:30 PM"; the year only when it isn't the current one. */
export function formatDayTime(time: Timestamp, now: Timestamp, timeZone?: string): string {
  const date = new Date(time)
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone })
  const sameYear = year.format(date) === year.format(new Date(now))
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  })
    .format(date)
    // Some engines put a narrow no-break space before AM/PM.
    .replace(/\u202f/g, ' ')
}

/** What the form holds. */
export interface EntryDraft {
  text: string
  type: LogEntryType | null
  sessionId: Id | null
}

/**
 * The changed fields to save, or null when there is nothing to save: no field
 * changed, or the text is blank. An entry whose session was deleted reads as
 * "no session", so leaving the picker there isn't a change.
 */
export function entryChanges(
  entry: LogEntry,
  draft: EntryDraft,
  sessions: readonly Session[],
): Partial<EntryDraft> | null {
  const text = draft.text.trim()
  if (text === '') return null

  const changes: Partial<EntryDraft> = {}
  if (text !== entry.text) changes.text = text
  if (draft.type !== entry.type) changes.type = draft.type
  if (draft.sessionId !== entrySessionId(entry, sessions)) changes.sessionId = draft.sessionId
  return Object.keys(changes).length === 0 ? null : changes
}
