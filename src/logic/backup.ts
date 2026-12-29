// What the import pop-up says about a backup file and about the data on this
// phone, so picking the wrong file is easy to see before it replaces anything.

import type { ExportTables } from './exportImport'
import type { BaseRecord } from './types'

export interface BackupCounts {
  games: number
  sessions: number
  notes: number
}

/** What the app would show from these tables: deleted records don't count. */
export function backupCounts(tables: ExportTables): BackupCounts {
  const live = (records: readonly BaseRecord[]) => records.filter((r) => r.deletedAt === null).length
  return { games: live(tables.games), sessions: live(tables.sessions), notes: live(tables.logEntries) }
}

/** For display, e.g. "5 games, 12 sessions, 1 note". */
export function formatCounts({ games, sessions, notes }: BackupCounts): string {
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  return [count(games, 'game'), count(sessions, 'session'), count(notes, 'note')].join(', ')
}

/** The import pop-up's title. */
export function importTitle(onPhone: ExportTables): string {
  return hasNoRecords(onPhone) ? 'Import this backup?' : 'Replace everything?'
}

/** True when there is nothing to back up. Deleted records and settings are still data. */
export function hasNoRecords(tables: ExportTables): boolean {
  return Object.values(tables).every((records) => records.length === 0)
}
