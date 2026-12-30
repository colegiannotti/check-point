// The Checkpoint screen's rules: logging a game "Only when I stop" (P2.19).
// See SPEC.md "Two ways to log".
//
// - There is no session to end, so nothing is saved before Done, and Done needs
//   something to save: a next-session note, a number, or both.
// - The number answers one of two questions. Once the run has a clock time, it's
//   the in-game clock; until then, how long I played, because many games have
//   no clock. Either can be switched to the other.
// - A clock time is saved on its own, with no session: I don't know when I
//   started, and the total follows the clock anyway. A length is saved as a
//   session that ended when I typed it.
// - What's typed is a draft, one per playthrough. The note is dated when I
//   started it, the number when I last changed it: that's when I read the clock.

import { EMPTY_CLOCK, formatClock, isClockEmpty, parseClock, type ClockFields } from './clockPrompt'
import { clockCheck, clockDoubtText, lastClockTime } from './clockRule'
import { canSaveEntry, type EntryScreenGame } from './entryForm'
import { formatPlaytime } from './homeDashboard'
import { isPlayedMinutes, lengthDoubtText } from './lengthRule'
import type { PlaytimeInput } from './playtime'
import type { Game, Id, Playthrough, Timestamp } from './types'

export interface CheckpointInput extends PlaytimeInput {
  games: readonly Game[]
}

/** What the number boxes ask for. */
export type CheckpointQuestion = 'clock' | 'length'

export interface CheckpointReady {
  kind: 'ready'
  game: EntryScreenGame
  /** The question to start with. */
  asksFirst: CheckpointQuestion
  /** The run's last clock time, or null. */
  lastClockMinutes: number | null
}

/** What the Checkpoint screen shows for a playthrough. */
export function checkpointScreen(input: CheckpointInput, playthroughId: Id, now: Timestamp): CheckpointReady | { kind: 'unavailable' } {
  const game = playthroughGame(playthroughId, input)
  if (game === null) return { kind: 'unavailable' }
  const last = lastClockTime(input.clockReadings, playthroughId, now)
  return {
    kind: 'ready',
    game: { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl },
    asksFirst: last === null ? 'length' : 'clock',
    lastClockMinutes: last?.minutes ?? null,
  }
}

/** What's typed on the Checkpoint screen but not saved yet. One per playthrough. */
export interface CheckpointDraft {
  playthroughId: Id
  text: string
  /** When the note's first visible character was typed. null = no note. */
  startedAt: Timestamp | null
  /** Which question the numbers answer. null = none typed, and the question wasn't switched. */
  asks: CheckpointQuestion | null
  fields: ClockFields
  /** When the numbers were last changed. null = none typed. */
  filledAt: Timestamp | null
}

/** The numbers always come with the question they answer. */
export type CheckpointDraftChange = { text: string } | { asks: CheckpointQuestion; fields: ClockFields }

/** The draft after a change, or null when there is nothing left to keep. */
export function nextCheckpointDraft(
  previous: CheckpointDraft | null,
  playthroughId: Id,
  change: CheckpointDraftChange,
  now: Timestamp,
): CheckpointDraft | null {
  const old = previous ?? { playthroughId, text: '', startedAt: null, asks: null, fields: EMPTY_CLOCK, filledAt: null }
  const next: CheckpointDraft =
    'text' in change
      ? { ...old, text: change.text, startedAt: canSaveEntry(change.text) ? (old.startedAt ?? now) : null }
      : { ...old, ...change, filledAt: isClockEmpty(change.fields) ? null : now }
  return next.text === '' && next.asks === null ? null : next
}

export interface CheckpointAnswer {
  /** There is something to save, and nothing in the boxes that can't be. */
  canSave: boolean
  /** The clock time or length, or null when there is none. */
  minutes: number | null
  /** Why it looks wrong (clockRule.ts, lengthRule.ts), or null. */
  warning: string | null
}

/** What the draft comes to. */
export function checkpointAnswer(input: CheckpointInput, playthroughId: Id, draft: CheckpointDraft | null, now: Timestamp): CheckpointAnswer {
  const { note, clock, played } = checkpointChanges(draft)
  const unfinished = draft !== null && !isClockEmpty(draft.fields) && !clock && !played
  return {
    canSave: !unfinished && (note ?? clock ?? played) !== undefined,
    minutes: clock?.minutes ?? played?.minutes ?? null,
    warning: clock
      ? clockDoubtText(clockCheck(input, playthroughId, { readAt: clock.readAt }, now), clock.minutes)
      : played
        ? lengthDoubtText(input, playthroughId, played)
        : null,
  }
}

/** What Done saves. Only what was entered; at most one of clock and played. */
export interface CheckpointChanges {
  note?: { text: string; startedAt: Timestamp }
  clock?: { minutes: number; readAt: Timestamp }
  played?: { minutes: number; endedAt: Timestamp }
}

export function checkpointChanges(draft: CheckpointDraft | null): CheckpointChanges {
  if (draft === null) return {}
  const { text, startedAt, asks, filledAt } = draft
  const minutes = filledAt === null ? null : parseClock(draft.fields)
  return {
    ...(startedAt !== null && canSaveEntry(text) && { note: { text, startedAt } }),
    ...(minutes !== null && filledAt !== null && asks === 'clock' && { clock: { minutes, readAt: filledAt } }),
    ...(minutes !== null && filledAt !== null && asks === 'length' && isPlayedMinutes(minutes) && { played: { minutes, endedAt: filledAt } }),
  }
}

export interface WaitingCheckpoint {
  playthroughId: Id
  title: string
  /** 'clock' or 'length' when only a number was typed. */
  kind: 'note' | CheckpointQuestion
  text: string
}

/** Home's lines for Checkpoint screens left without Done. */
export function waitingCheckpoints(
  drafts: readonly CheckpointDraft[],
  input: Pick<CheckpointInput, 'games' | 'playthroughs'>,
): WaitingCheckpoint[] {
  return drafts.flatMap((draft): WaitingCheckpoint[] => {
    const { playthroughId, text, asks, fields } = draft
    const game = playthroughGame(playthroughId, input)
    if (game === null) return []
    const line = { playthroughId, title: game.title }
    if (canSaveEntry(text)) return [{ ...line, kind: 'note', text: text.trim() }]
    if (asks === null || isClockEmpty(fields)) return []
    const minutes = parseClock(fields)
    const format = asks === 'clock' ? formatClock : formatPlaytime
    return [{ ...line, kind: asks, text: minutes === null ? `${fields.hours}:${fields.minutes}` : format(minutes) }]
  })
}

/** Reads the stored checkpoint drafts. Anything damaged is left out. */
export function readCheckpointDrafts(raw: string | null): CheckpointDraft[] {
  let list: unknown
  try {
    list = JSON.parse(raw ?? '[]')
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown): CheckpointDraft[] => {
    const o = (item ?? {}) as Record<string, unknown>
    if (typeof o.playthroughId !== 'string' || typeof o.text !== 'string') return []
    const asks = o.asks === 'clock' || o.asks === 'length' ? o.asks : null
    const { hours, minutes } = (o.fields ?? {}) as Record<string, unknown>
    const filledAt = asks === null ? null : readTime(o.filledAt)
    const fields = filledAt !== null && typeof hours === 'string' && typeof minutes === 'string' ? { hours, minutes } : EMPTY_CLOCK
    return [{ playthroughId: o.playthroughId, text: o.text, startedAt: readTime(o.startedAt), asks, fields, filledAt }]
  })
}

function readTime(value: unknown): Timestamp | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null
}

/** The live game of a live playthrough, or null. */
function playthroughGame(playthroughId: Id, { games, playthroughs }: { games: readonly Game[]; playthroughs: readonly Playthrough[] }): Game | null {
  const playthrough = playthroughs.find((p) => p.id === playthroughId && p.deletedAt === null)
  return games.find((g) => g.id === playthrough?.gameId && g.deletedAt === null) ?? null
}
