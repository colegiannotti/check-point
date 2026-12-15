// App settings: the default values and the rules a saved value must meet.
//
// Defaults are not stored. Reading settings on a fresh install gives these
// values without writing anything, and a stored record that lacks a field
// (because the field was added in a later version) gets the default for it.
// So changing a default here reaches everyone who never changed that setting,
// and adding a new setting needs no database migration.

import type { Settings } from './types'

/** The user-editable part of Settings: everything except the bookkeeping fields. */
export type SettingsValues = Pick<Settings, 'sessionMaxMinutes' | 'pinnedGameId'>

export const DEFAULT_SETTINGS: Readonly<SettingsValues> = Object.freeze({
  sessionMaxMinutes: 240, // 4 hours
  pinnedGameId: null,
})

/**
 * Fill in any setting missing from `stored` with its default.
 * `stored` may be undefined (nothing saved yet) or an older record.
 */
export function withDefaults(stored: Partial<SettingsValues> | undefined): SettingsValues {
  return {
    sessionMaxMinutes: stored?.sessionMaxMinutes ?? DEFAULT_SETTINGS.sessionMaxMinutes,
    pinnedGameId: stored?.pinnedGameId ?? DEFAULT_SETTINGS.pinnedGameId,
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
  return problems
}
