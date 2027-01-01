// Editing a saved game (P4a.11). See SPEC.md "Edit game". Every game: title,
// platform, release date, Endless. A game I played before it was in the app
// also: how it ended, hours, tier and review.
//
// - Save sends only what changed. So an exact end date from my old tracker stays
//   exact unless I change it, and the data layer checks no old values again.
// - Platform is the one the Library shows: where I play or played it once it
//   has been started, and where I plan to while it waits.
// - Hours can change only while they are all that's known about the playtime.
//   One number can't replace sessions or a row of clock times.

import { gameTitleProblem, spelledAsKnown } from './addGame'
import { dateFields, isDateFields, readDateFields, type DateFields } from './calendarDate'
import { shownPlatform } from './library'
import { isPastFields, pastOutcome, hoursText, readPastFields, type PastDetails, type PastFields } from './pastGame'
import type { PlaytimeInput } from './playtime'
import { addedAfterwards, latestRun, runEndDate } from './runs'
import type { CalendarDate, Game, Id, LogEntry, Playthrough, PlaythroughOutcome, Timestamp } from './types'

export type EditGameInput = PlaytimeInput & { games: readonly Game[]; entries: readonly LogEntry[] }

export interface EditableGame {
  game: Game
  platform: string | null
  /** The run whose end can be edited; null = none, this game wasn't added afterwards. */
  pastRun: Playthrough | null
  /** Its hours, or null when they can't be edited. */
  hours: PastHours | null
}

export interface PastHours {
  readingId: Id | null
  minutes: number | null
}

export function editableGame(gameId: Id, input: EditGameInput): EditableGame | null {
  const game = input.games.find((g) => g.id === gameId && g.deletedAt === null)
  if (game === undefined) return null
  const run = latestRun(gameId, input.playthroughs)
  const ended = game.stage === 'finished' || game.stage === 'dropped'
  const pastRun = ended && run !== null && addedAfterwards(run) ? run : null
  return { game, platform: shownPlatform(game, input.playthroughs), pastRun, hours: pastRun && pastHours(pastRun.id, input) }
}

function pastHours(runId: Id, { sessions, clockReadings }: PlaytimeInput): PastHours | null {
  const isLive = (r: { playthroughId: Id; deletedAt: Timestamp | null }) => r.playthroughId === runId && r.deletedAt === null
  const readings = clockReadings.filter(isLive)
  if (sessions.some(isLive) || readings.length > 1) return null
  return { readingId: readings[0]?.id ?? null, minutes: readings[0]?.inGameMinutes ?? null }
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------

export interface EditGameForm {
  title: string
  platform: string
  date: DateFields
  endless: boolean
  /** null = this game's end can't be edited. */
  past: PastFields | null
}

/** The form for the game as it's saved. */
export function savedGameForm({ game, platform, pastRun, hours }: EditableGame, timeZone?: string): EditGameForm {
  return {
    title: game.title,
    platform: platform ?? '',
    date: dateFields(game.releaseDate),
    endless: game.endless,
    past: pastRun && {
      outcome: pastRun.outcome!,
      ended: dateFields(runEndDate(pastRun, timeZone)),
      hours: hoursText(hours?.minutes ?? null),
      tier: game.tier,
      review: game.reviewText,
    },
  }
}

/** What an edit changes; a field that isn't there stays. */
export interface GameEdit {
  title?: string
  platform?: string | null
  releaseDate?: CalendarDate | null
  endless?: boolean
  past?: Partial<PastDetails> & { outcome?: PlaythroughOutcome }
}

/** What Save sends to repos.games.edit (null = nothing changed), or why it can't yet. */
export function editGameChanges(
  editable: EditableGame,
  form: EditGameForm,
  platforms: readonly string[],
  now: Timestamp,
  timeZone?: string,
): { changes: GameEdit | null } | { problem: string } {
  const { game, pastRun } = editable
  const titleProblem = gameTitleProblem(form.title)
  if (titleProblem !== null) return { problem: titleProblem }
  const release = readDateFields(form.date)
  if ('problem' in release) return release

  const changes: GameEdit = changed(
    { title: game.title, platform: editable.platform, releaseDate: game.releaseDate, endless: game.endless },
    { title: form.title.trim(), platform: spelledAsKnown(form.platform, platforms), releaseDate: release.date, endless: form.endless },
  )
  if (pastRun !== null && form.past !== null) {
    const outcome = pastRun.outcome!
    const stored = { outcome, endedOn: runEndDate(pastRun, timeZone), minutes: editable.hours?.minutes ?? null, tier: game.tier, reviewText: game.reviewText }
    const read = readPastFields(form.past, { startedAt: pastRun.startedAt, now, timeZone })
    if ('problem' in read) return read
    const past = changed(stored, { ...read.past, outcome: pastOutcome(form.past, form.endless, outcome) })
    if (Object.keys(past).length > 0) changes.past = past
  }
  return { changes: Object.keys(changes).length === 0 ? null : changes }
}

function changed<T extends object>(stored: T, typed: T): Partial<T> {
  const keys = (Object.keys(typed) as (keyof T)[]).filter((key) => typed[key] !== stored[key])
  return Object.fromEntries(keys.map((key) => [key, typed[key]])) as Partial<T>
}

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

/** What to keep while I type: null once the form is as it's saved. */
export function nextEditGameDraft(saved: EditGameForm, form: EditGameForm): EditGameForm | null {
  const flat = ({ title, platform, date, endless, past }: EditGameForm) =>
    JSON.stringify([title, platform, fieldsOf(date), endless, past && [past.outcome, fieldsOf(past.ended), past.hours, past.tier, past.review]])
  return flat(form) === flat(saved) ? null : form
}

const fieldsOf = ({ year, month, day }: DateFields) => [year, month, day]

/** The form to show: what I typed before, as far as it still fits the game. */
export function editGameForm(saved: EditGameForm, draft: EditGameForm | null): EditGameForm {
  return draft === null ? saved : { ...draft, past: saved.past && (draft.past ?? saved.past) }
}

/** Reads a stored draft. Anything damaged reads as no draft. */
export function readEditGameDraft(raw: string | null): EditGameForm | null {
  let value: unknown
  try {
    value = JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
  const d = value as EditGameForm | null
  const good =
    typeof d?.title === 'string' && typeof d.platform === 'string' && isDateFields(d.date) && typeof d.endless === 'boolean' &&
    (d.past === null || isPastFields(d.past))
  return good ? d : null
}

// ---------------------------------------------------------------------------
// Deleting
// ---------------------------------------------------------------------------

/** What goes with the game when I delete it, or null. */
export function alsoDeletes(gameId: Id, { playthroughs, sessions, clockReadings, entries }: EditGameInput): string | null {
  const runs = new Set(playthroughs.filter((p) => p.gameId === gameId && p.deletedAt === null).map((p) => p.id))
  const onRuns = (records: readonly { playthroughId: Id; deletedAt: Timestamp | null }[]) =>
    records.filter((r) => r.deletedAt === null && runs.has(r.playthroughId)).length
  const counts = [
    count(entries.filter((e) => e.gameId === gameId && e.deletedAt === null).length, 'note'),
    count(onRuns(sessions), 'session'),
    count(onRuns(clockReadings), 'clock time'),
  ].filter((text) => text !== null)
  if (counts.length === 0) return null
  const last = counts.pop()!
  return `Also deletes its ${counts.length === 0 ? last : `${counts.join(', ')} and ${last}`}.`
}

const count = (n: number, what: string) => (n === 0 ? null : `${n} ${what}${n === 1 ? '' : 's'}`)
