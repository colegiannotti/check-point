// Adding a clock time by hand, and changing a saved one (P4a.6). See SPEC.md
// "Game Detail". Whether a clock time looks wrong is decided by clockRule.ts;
// this is what the form holds and what Save sends.
//
// - Only a clock time that stands on its own has a date to change. One from a
//   session sits exactly at its start or end, or playtime would count minutes
//   twice; the games of one check-in share its moment; and hours I typed for a
//   game from before the app have no day at all.
// - The date box knows minutes only, so an untouched one keeps the exact time.

import { clockFields, EMPTY_CLOCK, formatClock, parseClock, type ClockFields } from './clockPrompt'
import { clockCheck, clockDoubtText, lastClockTime, nextClockTime } from './clockRule'
import { formatDayTime } from './dates'
import type { EntryScreenGame } from './entryForm'
import type { PlaytimeInput } from './playtime'
import { addedAfterwards } from './runs'
import type { ClockReading, Game, Id, Playthrough, Session, Timestamp } from './types'

/** Whether I can change when this clock time was taken. */
export function hasFreeDate(
  reading: ClockReading,
  { sessions, playthroughs }: { sessions: readonly Session[]; playthroughs: readonly Playthrough[] },
): boolean {
  if (reading.source === 'weekly' || isTypedHours(reading, playthroughs)) return false
  return !sessions.some((s) => s.id === reading.sessionId && s.deletedAt === null)
}

/** Hours I typed for a run from before it was in the app, stored as a clock time. */
export function isTypedHours(reading: ClockReading, playthroughs: readonly Playthrough[]): boolean {
  const run = playthroughs.find((p) => p.id === reading.playthroughId)
  return reading.source === 'manual' && run !== undefined && addedAfterwards(run)
}

// ---------------------------------------------------------------------------
// The date box (<input type="datetime-local">): local time, e.g. "2027-01-06T20:05"
// ---------------------------------------------------------------------------

export function whenText(time: Timestamp): string {
  const d = new Date(time)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`
}

export function readWhen(text: string, now: Timestamp): { time: Timestamp } | { problem: string } {
  const ms = Date.parse(text) // Without a zone it's read as local time.
  if (Number.isNaN(ms)) return { problem: 'Pick the day and time.' }
  return ms > Date.parse(now) ? { problem: 'That’s still to come.' } : { time: new Date(ms).toISOString() }
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

export type ClockTimeInput = PlaytimeInput & { games: readonly Game[] }

export interface ClockTimeForm {
  clock: ClockFields
  when: string
}

export interface ClockTimeScreen {
  playthroughId: Id
  game: EntryScreenGame
  /** The one being changed; null = adding. */
  readingId: Id | null
  /** Where it comes from, with its day when that can't change, e.g. "Sun, Jan 10 · Weekly check-in". */
  origin: string
  freeDate: boolean
  /** The form as it opens. */
  saved: ClockTimeForm
  /** The exact time behind saved.when. */
  savedAt: Timestamp
  around: string | null
}

/** What the screen starts with, or null when the clock time, its run or its game is gone. */
export function clockTimeScreen(
  target: { readingId: Id } | { playthroughId: Id },
  input: ClockTimeInput,
  now: Timestamp,
  timeZone?: string,
): ClockTimeScreen | null {
  const reading = 'readingId' in target ? input.clockReadings.find((r) => r.id === target.readingId && r.deletedAt === null) : undefined
  if ('readingId' in target && reading === undefined) return null
  const playthroughId = 'playthroughId' in target ? target.playthroughId : reading!.playthroughId
  const run = input.playthroughs.find((p) => p.id === playthroughId && p.deletedAt === null)
  const game = run && input.games.find((g) => g.id === run.gameId && g.deletedAt === null)
  if (game === undefined) return null

  const savedAt = reading?.takenAt ?? now
  return {
    playthroughId,
    game: { gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl },
    readingId: reading?.id ?? null,
    origin: reading === undefined ? 'Clock time' : originText(reading, input, now, timeZone),
    freeDate: reading === undefined || hasFreeDate(reading, input),
    saved: { clock: reading === undefined ? EMPTY_CLOCK : clockFields(reading.inGameMinutes), when: whenText(savedAt) },
    savedAt,
    around: aroundText(input, playthroughId, savedAt, reading?.id),
  }
}

function originText(reading: ClockReading, input: ClockTimeInput, now: Timestamp, timeZone?: string): string {
  if (isTypedHours(reading, input.playthroughs)) return 'Hours you typed'
  if (hasFreeDate(reading, input)) return 'Clock time'
  const what = { sessionStart: 'Start of a session', sessionEnd: 'End of a session', weekly: 'Weekly check-in', manual: 'In a session' }[reading.source]
  return `${formatDayTime(reading.takenAt, now, timeZone)} · ${what}`
}

/** The clock times next to this one, to compare with while typing. */
function aroundText({ clockReadings }: ClockTimeInput, playthroughId: Id, time: Timestamp, ownId?: Id | null): string | null {
  const others = clockReadings.filter((r) => r.id !== ownId)
  const last = lastClockTime(others, playthroughId, time)
  const next = nextClockTime(others, playthroughId, time)
  const parts = [last && `Before it: ${formatClock(last.minutes)}`, next && `After it: ${formatClock(next.minutes)}`].filter(Boolean)
  return parts.length === 0 ? null : parts.join(' · ')
}

/** What changes on a saved clock time; a field that isn't there stays. */
export interface ClockTimeChanges {
  inGameMinutes?: number
  takenAt?: Timestamp
}

export interface ClockTimeAnswer {
  /** What Save sends; null = nothing changed, or something isn't right yet. A new one has both fields. */
  changes: ClockTimeChanges | null
  /** What's wrong with the date, or null. The clock boxes say it themselves (clockNote). */
  problem: string | null
  /** Why the clock time looks wrong (clockRule.ts), or null. */
  warning: string | null
  around: string | null
}

/** What the form comes to. */
export function clockTimeAnswer(screen: ClockTimeScreen, input: ClockTimeInput, form: ClockTimeForm, now: Timestamp): ClockTimeAnswer {
  const { playthroughId, readingId, saved, savedAt } = screen
  const when = form.when === saved.when ? { time: savedAt } : readWhen(form.when, now)
  if ('problem' in when) return { changes: null, problem: when.problem, warning: null, around: null }

  const takenAt = when.time
  const around = aroundText(input, playthroughId, takenAt, readingId)
  const minutes = parseClock(form.clock)
  const isNew = readingId === null
  const changes: ClockTimeChanges = {
    ...(minutes !== null && (isNew || minutes !== parseClock(saved.clock)) && { inGameMinutes: minutes }),
    ...((isNew || takenAt !== savedAt) && { takenAt }),
  }
  if (minutes === null || Object.keys(changes).length === 0) return { changes: null, problem: null, warning: null, around }
  const check = clockCheck(input, playthroughId, { readAt: takenAt, ...(readingId !== null && { replaces: readingId }) }, now)
  return { changes, problem: null, warning: clockDoubtText(check, minutes), around }
}
