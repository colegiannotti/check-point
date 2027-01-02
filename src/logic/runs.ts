// Playthroughs: when one is over, and when it ended (P4a.11). See SPEC.md
// "Data model", Playthrough.
//
// - Only the outcome says a run is over. An empty end time can't: I may have
//   finished a game "some time in 2019", or not remember when.
// - The end is known exactly (endedAt: I ended it in the app), roughly
//   (endedOn: a date I typed), or not at all. Never both.
// - A run I played before it was in the app is recognised by those same facts,
//   so there is no flag to keep in step.

import { isCalendarDate } from './calendarDate'
import { localDay } from './dates'
import type { CalendarDate, Id, Playthrough, Timestamp } from './types'

/** Whether this run has ended. */
export const isOver = (run: Pick<Playthrough, 'outcome'>): boolean => run.outcome !== null

/** The game's run that is going on, else the one that ended last; null = it has none. */
export function latestRun(gameId: Id, playthroughs: readonly Playthrough[]): Playthrough | null {
  return runsByEnd(gameId, playthroughs).at(-1) ?? null
}

/** All of the game's runs, the one that ended first at the front and one going on last. */
export function runsByEnd(gameId: Id, playthroughs: readonly Playthrough[]): Playthrough[] {
  return playthroughs.filter((p) => p.gameId === gameId && p.deletedAt === null).sort(byEnd)
}

/**
 * Earliest end first: unknown, then by date, then the one going on. Dates and
 * times compare as text, so "2019" comes before any day in 2019.
 */
function byEnd(a: Playthrough, b: Playthrough): number {
  const key = (p: Playthrough) => [isOver(p) ? '1' : '2', p.endedAt ?? p.endedOn ?? '', p.startedAt ?? '', p.createdAt, p.id]
  const other = key(b)
  for (const [i, part] of key(a).entries()) if (part !== other[i]) return part < other[i] ? -1 : 1
  return 0
}

/** Whether I had already played this run when it was added, here or by a file I imported. */
export function addedAfterwards(run: Playthrough): boolean {
  return isOver(run) && (run.endedAt === null || run.endedAt < run.createdAt)
}

/** When the run ended, as precisely as known; null = not known, or still going. */
export function runEndDate(run: Playthrough, timeZone?: string): CalendarDate | null {
  return run.endedAt === null ? run.endedOn : localDay(run.endedAt, timeZone)
}

/** Why this can't be stored, or null. Saving and importing both ask here. */
export function runProblem({ endedAt, endedOn, outcome }: Pick<Playthrough, 'endedAt' | 'endedOn' | 'outcome'>): string | null {
  if (outcome === null && (endedAt !== null || endedOn !== null)) return 'it has an end but no outcome'
  if (endedAt !== null && endedOn !== null) return 'it has both an exact and a rough end'
  return endedOn === null || isCalendarDate(endedOn) ? null : `${endedOn} isn't a date`
}

/** What's wrong with an end date I typed, or null. Compared only as precisely as it was typed. */
export function endedOnProblem(endedOn: CalendarDate, startedAt: Timestamp | null, now: Timestamp, timeZone?: string): string | null {
  if (endedOn > localDay(now, timeZone).slice(0, endedOn.length)) return 'That end date is still to come.'
  if (startedAt === null || endedOn >= localDay(startedAt, timeZone).slice(0, endedOn.length)) return null
  const start = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone }).format(new Date(startedAt))
  return `That’s before you started it, on ${start}.`
}
