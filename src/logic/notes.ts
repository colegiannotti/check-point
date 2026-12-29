// A game's notes, and which of them Home shows (P2.18). See SPEC.md "Home screen detail".
//
// - Newest first by loggedAt (when the note was started), ties → lower id.
// - "Where you left off" is the newest next-session note, until it's marked
//   done. Done doesn't bring back an older one: that step is older still.
// - Under it, the last two of the other notes, so none shows twice.

import { formatDay } from './dates'
import { ENTRY_TYPE_OPTIONS } from './entryForm'
import type { Id, LogEntry, Timestamp } from './types'

/** How many notes Home shows under "Your notes". */
const HOME_NOTES = 2

/** All of a game's notes, newest first, without deleted ones. */
export function gameNotes(gameId: Id, entries: readonly LogEntry[]): LogEntry[] {
  return entries.filter((e) => e.gameId === gameId && e.deletedAt === null).sort(newestFirst)
}

export interface HomeNotes {
  /** The next step, on top of the dashboard; null = none, or it's done. */
  leftOff: LogEntry | null
  recent: LogEntry[]
  /** All of the game's notes, the one on top included. */
  count: number
}

export function homeNotes(gameId: Id, entries: readonly LogEntry[]): HomeNotes {
  const notes = gameNotes(gameId, entries)
  const nextStep = notes.find((n) => n.type === 'nextSessionNote')
  const leftOff = nextStep !== undefined && nextStep.doneAt === null ? nextStep : null
  return { leftOff, recent: notes.filter((n) => n !== leftOff).slice(0, HOME_NOTES), count: notes.length }
}

/** What the list says above a note, e.g. "Sun, Dec 27 · Next-session note · Done". */
export function noteLabel(note: LogEntry, now: Timestamp, timeZone?: string): string {
  const type = ENTRY_TYPE_OPTIONS.find((o) => o.type === note.type)?.label
  return [formatDay(note.loggedAt, now, timeZone), type, note.doneAt !== null && 'Done'].filter(Boolean).join(' · ')
}

/** ISO strings compare as text. */
function newestFirst(a: LogEntry, b: LogEntry): number {
  if (a.loggedAt !== b.loggedAt) return a.loggedAt > b.loggedAt ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
