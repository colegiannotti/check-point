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
import type { Game, Id, LoggingStyle, Timestamp } from './types'

export interface WeeklyInput extends PlaytimeInput, Pick<SettingsValues, 'weeklyDay' | 'weeklyCheckedAt'> {
  games: readonly Game[]
  /** The setting, for a game without its own choice. */
  loggingStyle: LoggingStyle
}

/** How many days before its day a check-in counts for it. */
const EARLY_DAYS = 2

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
  /** When a number was last changed: that's when I read the clocks. */
  filledAt: Timestamp
}

/** The draft after a change, or null when there is nothing left to keep. */
export function nextWeeklyDraft(previous: WeeklyDraft | null, playthroughId: Id, typed: ClockFields, now: Timestamp): WeeklyDraft | null {
  const fields = { ...previous?.fields, [playthroughId]: typed }
  if (isClockEmpty(typed)) delete fields[playthroughId]
  return Object.keys(fields).length === 0 ? null : { fields, filledAt: now }
}

export interface WeeklyAnswerRow extends WeeklyGame {
  /** What the typed clock time comes to, e.g. "+2h 10m"; null = nothing typed, or not a clock time. */
  gain: string | null
  /** Why it looks wrong (clockRule.ts), or null. */
  warning: string | null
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
    if (draft === null || fields === undefined) return { ...game, gain: null, warning: null }
    typed++
    const minutes = parseClock(fields)
    if (minutes === null) {
      unfinished = true
      return { ...game, gain: null, warning: null }
    }
    const gained = game.lastMinutes === null ? null : minutes - game.lastMinutes
    if (gained !== null && gained > 0) gains.push(gained)
    return {
      ...game,
      gain: gainText(gained),
      warning: clockDoubtText(clockCheck(input, game.playthroughId, { readAt: draft.filledAt }, now), minutes),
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
  clocks: { playthroughId: Id; minutes: number }[]
}

export function weeklyChanges(input: WeeklyInput, draft: WeeklyDraft, now: Timestamp): WeeklyChanges {
  return {
    readAt: draft.filledAt,
    clocks: weeklyGames(input, now).flatMap(({ playthroughId, lastMinutes }) => {
      const fields = draft.fields[playthroughId]
      const minutes = fields === undefined ? null : parseClock(fields)
      return minutes === null || minutes === lastMinutes ? [] : [{ playthroughId, minutes }]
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
  const { fields, filledAt } = (stored ?? {}) as Record<string, unknown>
  if (typeof filledAt !== 'string' || Number.isNaN(Date.parse(filledAt))) return null
  if (typeof fields !== 'object' || fields === null) return null
  const good = Object.entries(fields as Record<string, unknown>).flatMap(([id, value]): [Id, ClockFields][] => {
    const { hours, minutes } = (value ?? {}) as Record<string, unknown>
    return typeof hours === 'string' && typeof minutes === 'string' ? [[id, { hours, minutes }]] : []
  })
  return good.length === 0 ? null : { fields: Object.fromEntries(good), filledAt }
}
