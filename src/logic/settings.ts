// App settings: the default values and the rules a saved value must meet.
//
// Defaults are not stored. Reading settings on a fresh install gives these
// values without writing anything, and a stored record that lacks a field
// (because the field was added in a later version) gets the default for it.
// So changing a default here reaches everyone who never changed that setting,
// and adding a new setting needs no database migration.

import { formatPlaytime } from './homeDashboard'
import { isPastAutoClose } from './sessions'
import { LOGGING_STYLES, type Game, type LoggingStyle, type Session, type Settings, type Timestamp } from './types'

/** The user-editable part of Settings: everything except the bookkeeping fields. */
export type SettingsValues = Pick<Settings, 'sessionMaxMinutes' | 'pinnedGameId' | 'loggingStyle' | 'weeklyDay' | 'weeklyCheckedAt'>

export const DEFAULT_SETTINGS: Readonly<SettingsValues> = Object.freeze({
  sessionMaxMinutes: 240, // 4 hours
  pinnedGameId: null,
  loggingStyle: 'startEnd',
  weeklyDay: 0, // Sunday
  weeklyCheckedAt: null,
})

/**
 * Fill in any setting missing from `stored` with its default.
 * `stored` may be undefined (nothing saved yet) or an older record.
 */
export function withDefaults(stored: Partial<SettingsValues> | undefined): SettingsValues {
  return {
    sessionMaxMinutes: stored?.sessionMaxMinutes ?? DEFAULT_SETTINGS.sessionMaxMinutes,
    pinnedGameId: stored?.pinnedGameId ?? DEFAULT_SETTINGS.pinnedGameId,
    loggingStyle: stored?.loggingStyle ?? DEFAULT_SETTINGS.loggingStyle,
    weeklyDay: stored?.weeklyDay ?? DEFAULT_SETTINGS.weeklyDay,
    weeklyCheckedAt: stored?.weeklyCheckedAt ?? DEFAULT_SETTINGS.weeklyCheckedAt,
  }
}

/**
 * What's wrong with these settings values, as readable messages.
 * An empty list means they're valid. Only checks the fields present.
 * (Whether pinnedGameId points at a real game is the data layer's check.)
 */
export function settingsProblems(values: Partial<SettingsValues>): string[] {
  const problems: string[] = []
  const max = values.sessionMaxMinutes
  if (max !== undefined && !(Number.isInteger(max) && max >= 1)) {
    problems.push(`sessionMaxMinutes must be a whole number of minutes, at least 1 (got ${String(max)})`)
  }
  const style = values.loggingStyle
  if (style !== undefined && !LOGGING_STYLES.includes(style)) {
    problems.push(`loggingStyle must be one of ${LOGGING_STYLES.join(', ')} (got ${String(style)})`)
  }
  const day = values.weeklyDay
  if (day !== undefined && !(Number.isInteger(day) && day >= 0 && day <= 6)) {
    problems.push(`weeklyDay must be 0 (Sunday) to 6 (Saturday) (got ${String(day)})`)
  }
  const checked = values.weeklyCheckedAt
  if (checked !== undefined && checked !== null && Number.isNaN(Date.parse(checked))) {
    problems.push(`weeklyCheckedAt must be a time (got ${String(checked)})`)
  }
  return problems
}

/** How a game is logged: its own choice, else the setting. */
export function loggingStyleOf(game: Pick<Game, 'loggingStyle'>, setting: LoggingStyle): LoggingStyle {
  return game.loggingStyle ?? setting
}

/** Whether anything is logged once a week: every game, or one by its own choice. */
export function usesWeekly(setting: LoggingStyle, games: readonly Pick<Game, 'loggingStyle' | 'deletedAt'>[]): boolean {
  return setting === 'weekly' || games.some((g) => g.deletedAt === null && g.loggingStyle === 'weekly')
}

/** The longest session limit the Settings screen offers. */
const LONGEST_MAX_HOURS = 12

/** The session limits to pick from: 1 to 12 hours, plus the saved one if it's something else. */
export function sessionMaxOptions(current: number): { minutes: number; label: string }[] {
  const options = Array.from({ length: LONGEST_MAX_HOURS }, (_, i) => ({
    minutes: (i + 1) * 60,
    label: i === 0 ? '1 hour' : `${i + 1} hours`,
  }))
  if (options.some((o) => o.minutes === current)) return options
  return [...options, { minutes: current, label: formatPlaytime(current) }].sort((a, b) => a.minutes - b.minutes)
}

/**
 * Why the session max can't change to this right now, or null. A limit the
 * running session has already passed (with its 10 minutes to answer) would
 * close it at once, with a guessed end time, while I'm playing.
 */
export function sessionMaxProblem(sessions: readonly Session[], maxMinutes: number, now: Timestamp): string | null {
  return sessions.some((s) => isPastAutoClose(s, now, maxMinutes))
    ? 'Your running session is already longer than that. End it first, or pick a longer limit.'
    : null
}
