// Log Entry screen rules (P2.6). See SPEC.md "Quick capture".
//
// - The screen writes to the current game, read once when it opens, so the
//   "Saved to [game]" toast always names the game the screen showed, even if
//   the current game changes while I type.
// - Type is optional: chips in the design order, none picked to start;
//   tapping the picked chip clears it.
// - Save needs a visible character (the data layer trims and refuses blank too).
// - The save toast lasts a few seconds; the timing takes "now" as a parameter.

import { currentGameId, type CurrentGameInput } from './currentGame'
import type { Id, LogEntryType } from './types'

export const ENTRY_TYPE_OPTIONS: readonly { type: LogEntryType; label: string }[] = [
  { type: 'thought', label: 'Thought' },
  { type: 'planNote', label: 'Plan note' },
  { type: 'nextSessionNote', label: 'Next-session note' },
]

/** Chip tap: pick the tapped type, or clear it if it was already picked. */
export function toggleEntryType(current: LogEntryType | null, tapped: LogEntryType): LogEntryType | null {
  return current === tapped ? null : tapped
}

export function canSaveEntry(text: string): boolean {
  return text.trim() !== ''
}

export function savedToastMessage(gameTitle: string): string {
  return `Saved to ${gameTitle}`
}

/** How long the save toast (with Undo) stays up. */
export const SAVE_TOAST_MS = 5_000

/** Milliseconds left before a toast shown at shownAtMs goes away (0 = gone). */
export function toastRemainingMs(shownAtMs: number, nowMs: number, durationMs: number = SAVE_TOAST_MS): number {
  return Math.max(0, shownAtMs + durationMs - nowMs)
}

export interface EntryScreenGame {
  gameId: Id
  title: string
  coverArtUrl: string | null
}

/** The game the Log Entry screen writes about: the current game, or null (nothing to write to). */
export function entryScreenGame(input: CurrentGameInput): EntryScreenGame | null {
  const id = currentGameId(input)
  const game = input.games.find((g) => g.id === id)
  if (game === undefined) return null
  return { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl }
}
