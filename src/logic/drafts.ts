// Draft rules: text typed but not saved yet (P2.15). See SPEC.md "Log entries".
//
// - A new note's draft remembers its game and when it was started, so a note
//   finished the next day still goes to that game and that evening's session.
// - It starts with its first visible character. A picked type is kept even
//   before there is text, but only text makes it a note worth bringing back.
// - There is one New Entry draft at a time; Edit Entry has one per entry.
// - An edit draft exists only while something differs from the saved entry.
// - Undo (after Save or Clear) never replaces a note I started since.
//
// Drafts are not records: no id, not in the export file. src/data/drafts.ts
// stores them.

import type { EntryDraft } from './entryEdit'
import { canSaveEntry, ENTRY_TYPE_OPTIONS, type EntryScreenGame } from './entryForm'
import { entrySessionId } from './logEntries'
import type { Game, Id, LogEntry, LogEntryType, Session, Timestamp } from './types'

export interface NewEntryDraft {
  gameId: Id
  text: string
  type: LogEntryType | null
  /** When its first visible character was typed. */
  startedAt: Timestamp
}

export function draftHasText(draft: NewEntryDraft | null): draft is NewEntryDraft {
  return draft !== null && canSaveEntry(draft.text)
}

/** The draft after a change on New Entry, or null when there is nothing left to keep. */
export function nextNewDraft(
  previous: NewEntryDraft | null,
  form: Omit<NewEntryDraft, 'startedAt'>,
  now: Timestamp,
): NewEntryDraft | null {
  if (!canSaveEntry(form.text) && form.type === null) return null
  return { ...form, startedAt: draftHasText(previous) ? previous.startedAt : now }
}

/** What Undo puts back: the old note, or null when a newer one is in the way. */
export function undoDraft(current: NewEntryDraft | null, old: NewEntryDraft): NewEntryDraft | null {
  return draftHasText(current) ? null : old
}

/** The game New Entry writes about: the waiting note's own game while it exists, else `current`. */
export function entryFormGame(
  draft: NewEntryDraft | null,
  games: readonly Game[],
  current: EntryScreenGame | null,
): EntryScreenGame | null {
  const own = draftHasText(draft) ? liveGame(draft.gameId, games) : undefined
  return own ? { gameId: own.id, title: own.title, coverArtUrl: own.coverArtUrl } : current
}

/** Home's "Unsaved note" line, or null. No title when its game was deleted. */
export function waitingNote(
  draft: NewEntryDraft | null,
  games: readonly Game[],
): { title: string | null; text: string } | null {
  if (!draftHasText(draft)) return null
  return { title: liveGame(draft.gameId, games)?.title ?? null, text: draft.text.trim() }
}

function liveGame(id: Id, games: readonly Game[]): Game | undefined {
  return games.find((g) => g.id === id && g.deletedAt === null)
}

/** The draft after a change on Edit Entry, or null when the form matches the saved entry again. */
export function nextEditDraft(entry: LogEntry, form: EntryDraft, sessions: readonly Session[]): EntryDraft | null {
  const same =
    form.text === entry.text && form.type === entry.type && form.sessionId === entrySessionId(entry, sessions)
  return same ? null : form
}

/** What Edit Entry shows: the unfinished edit if there is one, else the saved entry. */
export function editFormValues(entry: LogEntry, draft: EntryDraft | null, sessions: readonly Session[]): EntryDraft {
  const own = entrySessionId(entry, sessions)
  if (draft === null) return { text: entry.text, type: entry.type, sessionId: own }
  const known = draft.sessionId === null || sessions.some((s) => s.id === draft.sessionId && s.deletedAt === null)
  return { ...draft, sessionId: known ? draft.sessionId : own }
}

/** Reads a stored New Entry draft. Anything damaged reads as no draft. */
export function readNewDraft(raw: string | null): NewEntryDraft | null {
  const o = parseObject(raw)
  if (o === null || typeof o.text !== 'string' || typeof o.gameId !== 'string') return null
  if (typeof o.startedAt !== 'string' || Number.isNaN(Date.parse(o.startedAt))) return null
  return { gameId: o.gameId, text: o.text, type: readType(o.type), startedAt: o.startedAt }
}

/** Reads a stored Edit Entry draft. Anything damaged reads as no draft. */
export function readEditDraft(raw: string | null): EntryDraft | null {
  const o = parseObject(raw)
  if (o === null || typeof o.text !== 'string') return null
  return { text: o.text, type: readType(o.type), sessionId: typeof o.sessionId === 'string' ? o.sessionId : null }
}

function readType(value: unknown): LogEntryType | null {
  return ENTRY_TYPE_OPTIONS.find((option) => option.type === value)?.type ?? null
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}
