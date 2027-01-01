// The weekly check-in: logging games "Once a week" (P2.22). See SPEC.md "Once a
// week". What it came to afterwards is weeklyPlay.ts.
//
// - It's one list of every game I'm playing that is logged weekly, each with its
//   in-game clock. A game I didn't play stays blank.
// - Done or skipped, it stores when (the setting weeklyCheckedAt): with every
//   game blank there is no clock time that could tell.
// - It comes up on the day picked in Settings and stays until done. A late one
//   doesn't move the day. One up to two days early counts for the coming day, so
//   Saturday evening isn't asked again on Sunday.
// - A clock that says the same as last time means I didn't play, so it isn't
//   saved: a clock time shows when I last played.
// - A game started since the last check-in has no clock time to count from. Only I
//   know whether its save was new, so a checkbox asks. A new save really did
//   stand at 0:00 when I started playing, and that is saved as a clock time too:
//   the week's play then follows from the same subtraction as always.
// - All clock times of a check-in get one moment, when I last typed. That makes
//   them equals, and the current-game rule can pick the one played most.
// - What's typed is a draft until Done.

import { formatClock, isClockEmpty, parseClock, type ClockFields } from './clockPrompt'
import { clockCheck, clockDoubtText, lastClockTime } from './clockRule'
import { localDayNumber, localWeekday } from './dates'
import { formatPlaytime } from './homeDashboard'
import { openPlaythrough } from './logEntries'
import type { PlaytimeInput } from './playtime'
import { loggingStyleOf, type SettingsValues } from './settings'
import type { ClockReading, Game, Id, LoggingStyle, Timestamp } from './types'

export interface WeeklyInput extends PlaytimeInput, Pick<SettingsValues, 'weeklyDay' | 'weeklyCheckedAt'> {
  games: readonly Game[]
  /** The setting, for a game without its own choice. */
  loggingStyle: LoggingStyle
}

/** How many days before its day a check-in counts for it. */
const EARLY_DAYS = 2
const DAY_MS = 24 * 60 * 60_000

/** Whether it's time for a check-in. Due at once when there never was one: it gives the starting points. */
export function weeklyDue(
  { weeklyDay, weeklyCheckedAt }: Pick<WeeklyInput, 'weeklyDay' | 'weeklyCheckedAt'>,
  now: Timestamp,
  timeZone?: string,
): boolean {
  if (weeklyCheckedAt === null) return true
  const daysSince = (localWeekday(now, timeZone) - weeklyDay + 7) % 7
  const dueDay = localDayNumber(now, timeZone) - daysSince
  return localDayNumber(weeklyCheckedAt, timeZone) < dueDay - EARLY_DAYS
}

export interface WeeklyGame {
  playthroughId: Id
  title: string
  /** The run's last clock time, or null. */
  lastMinutes: number | null
}

/** The games a check-in asks about, by title. */
export function weeklyGames({ games, playthroughs, clockReadings, loggingStyle }: WeeklyInput, now: Timestamp): WeeklyGame[] {
  return games
    .filter((g) => g.deletedAt === null && g.stage === 'playing' && loggingStyleOf(g, loggingStyle) === 'weekly')
    .sort((a, b) => a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1))
    .flatMap((g) => {
      const run = openPlaythrough(g.id, playthroughs)
      if (run === null) return []
      return [{ playthroughId: run.id, title: g.title, lastMinutes: lastClockTime(clockReadings, run.id, now)?.minutes ?? null }]
    })
}

/** What's typed on the check-in but not saved yet. */
export interface WeeklyDraft {
  /** The boxes per playthrough; only those with something in them. */
  fields: Record<Id, ClockFields>
  /** The playthroughs I said are a new save. */
  newSaves: Id[]
  /** When a number was last changed: that's when I read the clocks. */
  filledAt: Timestamp
}

/** The draft after a change, or null when there is nothing left to keep. */
export function nextWeeklyDraft(previous: WeeklyDraft | null, playthroughId: Id, typed: ClockFields, now: Timestamp): WeeklyDraft | null {
  const fields = { ...previous?.fields, [playthroughId]: typed }
  if (isClockEmpty(typed)) delete fields[playthroughId]
  if (Object.keys(fields).length === 0) return null
  return { fields, newSaves: (previous?.newSaves ?? []).filter((id) => id in fields), filledAt: now }
}

/** The draft after ticking or clearing "New save". The clocks weren't read again, so their time stays. */
export function withNewSave(draft: WeeklyDraft, playthroughId: Id, isNew: boolean): WeeklyDraft {
  const others = draft.newSaves.filter((id) => id !== playthroughId)
  return { ...draft, newSaves: isNew ? [...others, playthroughId] : others }
}

/** Whether the run started since the last check-in (without one, in the last 7 days) and has no clock time. */
function startedSince({ playthroughs, weeklyCheckedAt }: WeeklyInput, { playthroughId, lastMinutes }: WeeklyGame, now: Timestamp): boolean {
  const run = playthroughs.find((p) => p.id === playthroughId)
  if (run === undefined || lastMinutes !== null || run.startedAt === null) return false
  const since = weeklyCheckedAt === null ? Date.parse(now) - 7 * DAY_MS : Date.parse(weeklyCheckedAt)
  return Date.parse(run.startedAt) > since
}

/** The records as they'd be with 0:00 at the run's start. */
function withStart(input: WeeklyInput, playthroughId: Id): WeeklyInput {
  const takenAt = input.playthroughs.find((p) => p.id === playthroughId)?.startedAt
  if (takenAt == null) return input
  const zero: ClockReading = {
    id: '', createdAt: takenAt, updatedAt: takenAt, deletedAt: null, playthroughId, sessionId: null, inGameMinutes: 0, takenAt, source: 'weekly',
  }
  return { ...input, clockReadings: [...input.clockReadings, zero] }
}

export interface WeeklyAnswerRow extends WeeklyGame {
  /** What the typed clock time comes to, e.g. "+2h 10m"; null = nothing typed, or not a clock time. */
  gain: string | null
  /** Why it looks wrong (clockRule.ts), or null. */
  warning: string | null
  /** Show the "New save" checkbox, and whether it's ticked. */
  asksNewSave: boolean
  newSave: boolean
}

export interface WeeklyAnswer {
  rows: WeeklyAnswerRow[]
  /** All the gains together; null with fewer than two. */
  totalMinutes: number | null
  /** There is something to save, and nothing in the boxes that can't be. */
  canSave: boolean
}

/** What the draft comes to, per game. */
export function weeklyAnswer(input: WeeklyInput, draft: WeeklyDraft | null, now: Timestamp): WeeklyAnswer {
  const gains: number[] = []
  let typed = 0
  let unfinished = false
  const rows = weeklyGames(input, now).map((game): WeeklyAnswerRow => {
    const fields = draft?.fields[game.playthroughId]
    const blank = { ...game, gain: null, warning: null, asksNewSave: false, newSave: false }
    if (draft === null || fields === undefined) return blank
    typed++
    const minutes = parseClock(fields)
    if (minutes === null) {
      unfinished = true
      return blank
    }
    const asksNewSave = minutes > 0 && startedSince(input, game, now)
    const newSave = asksNewSave && draft.newSaves.includes(game.playthroughId)
    const from = newSave ? 0 : game.lastMinutes
    const gained = from === null ? null : minutes - from
    const records = newSave ? withStart(input, game.playthroughId) : input
    if (gained !== null && gained > 0) gains.push(gained)
    return {
      ...game,
      gain: gainText(gained),
      warning: clockDoubtText(clockCheck(records, game.playthroughId, { readAt: draft.filledAt }, now), minutes),
      asksNewSave,
      newSave,
    }
  })
  return {
    rows,
    totalMinutes: gains.length < 2 ? null : gains.reduce((a, b) => a + b, 0),
    canSave: typed > 0 && !unfinished,
  }
}

function gainText(gained: number | null): string {
  if (gained === null) return 'Starting point'
  if (gained === 0) return 'Not played'
  return gained < 0 ? 'Lower than last time' : `+${formatPlaytime(gained)}`
}

/** What Done saves: a clock time per game I played. */
export interface WeeklyChanges {
  readAt: Timestamp
  /** newSave: the clock stood at 0:00 when I started playing. */
  clocks: { playthroughId: Id; minutes: number; newSave?: boolean }[]
}

export function weeklyChanges(input: WeeklyInput, draft: WeeklyDraft, now: Timestamp): WeeklyChanges {
  return {
    readAt: draft.filledAt,
    clocks: weeklyAnswer(input, draft, now).rows.flatMap(({ playthroughId, lastMinutes, newSave }) => {
      const fields = draft.fields[playthroughId]
      const minutes = fields === undefined ? null : parseClock(fields)
      if (minutes === null || minutes === lastMinutes) return []
      return [{ playthroughId, minutes, ...(newSave && { newSave }) }]
    }),
  }
}

/** Home's "Weekly check-in" row: one is due, or one is half typed. null = no row. */
export function weeklyRow(input: WeeklyInput, draft: WeeklyDraft | null, now: Timestamp, timeZone?: string): 'due' | 'unsaved' | null {
  const games = weeklyGames(input, now)
  if (games.length === 0) return null
  if (draft !== null && games.some((g) => draft.fields[g.playthroughId] !== undefined)) return 'unsaved'
  return weeklyDue(input, now, timeZone) ? 'due' : null
}

/** "Last time it said 8:25", under a game's title. */
export function lastClockText({ lastMinutes }: WeeklyGame): string {
  return lastMinutes === null ? 'No clock time yet' : `Was ${formatClock(lastMinutes)}`
}

/** Reads the stored draft. Anything damaged is left out. */
export function readWeeklyDraft(raw: string | null): WeeklyDraft | null {
  let stored: unknown
  try {
    stored = JSON.parse(raw ?? 'null')
  } catch {
    return null
  }
  const { fields, newSaves, filledAt } = (stored ?? {}) as Record<string, unknown>
  if (typeof filledAt !== 'string' || Number.isNaN(Date.parse(filledAt))) return null
  if (typeof fields !== 'object' || fields === null) return null
  const good = Object.entries(fields as Record<string, unknown>).flatMap(([id, value]): [Id, ClockFields][] => {
    const { hours, minutes } = (value ?? {}) as Record<string, unknown>
    return typeof hours === 'string' && typeof minutes === 'string' ? [[id, { hours, minutes }]] : []
  })
  if (good.length === 0) return null
  return {
    fields: Object.fromEntries(good),
    newSaves: Array.isArray(newSaves) ? newSaves.filter((id): id is Id => typeof id === 'string') : [],
    filledAt,
  }
}
