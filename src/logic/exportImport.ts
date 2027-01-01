// Export file format: one JSON object holding every record Checkpoint stores.
//
// Browser storage is not a backup (SPEC: Export and import), so this file is
// the backup. It holds facts only, the same records the database holds,
// soft-deleted ones included: a deleted record is still part of the history,
// and a future sync needs to know about deletions.
//
// This module only shapes the file. Reading the database is src/data's job
// (exportData.ts); saving the file is the UI's (Settings screen). Import and
// its migrations are in importFile.ts.

import type {
  ClockReading,
  Game,
  LogEntry,
  Playthrough,
  RubricCategory,
  RubricScore,
  RubricSubcategory,
  Session,
  Settings,
  Timestamp,
} from './types'

/**
 * Version of the export file format. Bump it together with the Dexie
 * DB_VERSION (src/data/db.ts) and add an import migration from the old version
 * (CLAUDE.md, Gotchas). A test in src/data fails if the two drift apart.
 * 2 = sessions have stillPlayingAt (P1.6).
 * 3 = sessions have endState instead of autoClosed (P2.17).
 * 4 = notes have doneAt (P2.18).
 * 5 = games and settings have loggingStyle (P2.19).
 * 6 = games have endless, and the stage 'onBreak' exists (P4a.1).
 * 7 = games have platform (P4a.4).
 * 8 = settings have weeklyDay and weeklyCheckedAt, and the logging style and clock reading source 'weekly' exist (P2.22).
 * 9 = playthroughs have endedOn, and their startedAt may be null (P4a.11).
 */
export const EXPORT_SCHEMA_VERSION = 9

/** Marks the file as a Checkpoint export, so import can reject any other JSON. */
export const EXPORT_FORMAT = 'checkpoint-export'

/** Every stored table, by name. The export holds one list per table. */
export interface ExportTables {
  games: Game[]
  playthroughs: Playthrough[]
  sessions: Session[]
  clockReadings: ClockReading[]
  logEntries: LogEntry[]
  rubricCategories: RubricCategory[]
  rubricSubcategories: RubricSubcategory[]
  rubricScores: RubricScore[]
  /** Empty when settings were never changed: defaults live in code, not in storage. */
  settings: Settings[]
}

/** Table names in file order. Also a runtime list, so tests can compare it to the database's tables. */
export const EXPORT_TABLE_NAMES = [
  'games',
  'playthroughs',
  'sessions',
  'clockReadings',
  'logEntries',
  'rubricCategories',
  'rubricSubcategories',
  'rubricScores',
  'settings',
] as const satisfies readonly (keyof ExportTables)[]

export interface ExportHeader {
  format: typeof EXPORT_FORMAT
  schemaVersion: number
  /** When the file was made (ISO UTC). The only part that differs between two exports of the same data. */
  exportedAt: Timestamp
  /** App version that wrote the file (package.json "version"), for troubleshooting. */
  appVersion: string
}

export interface ExportFile extends ExportHeader {
  tables: ExportTables
}

export interface BuildExportInput {
  tables: ExportTables
  exportedAt: Timestamp
  appVersion: string
}

/**
 * Builds the export object. Each table's records are sorted by id, so the same
 * data always gives the same file no matter what order the database returned
 * it in (needed for P1.10's round-trip test, and for diffing two backups).
 * Records are copied, so later changes to the input don't change the export.
 */
export function buildExport({ tables, exportedAt, appVersion }: BuildExportInput): ExportFile {
  return {
    format: EXPORT_FORMAT,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt,
    appVersion,
    tables: {
      games: sortById(tables.games),
      playthroughs: sortById(tables.playthroughs),
      sessions: sortById(tables.sessions),
      clockReadings: sortById(tables.clockReadings),
      logEntries: sortById(tables.logEntries),
      rubricCategories: sortById(tables.rubricCategories),
      rubricSubcategories: sortById(tables.rubricSubcategories),
      rubricScores: sortById(tables.rubricScores),
      settings: sortById(tables.settings),
    },
  }
}

/** The file's text: pretty-printed JSON (2-space indent), readable if I ever open it. */
export function exportToJson(file: ExportFile): string {
  return JSON.stringify(file, null, 2) + '\n'
}

/**
 * Suggested file name, e.g. "checkpoint-2026-12-16T14-05-09Z.json".
 * Time is included so two exports on one day don't overwrite each other;
 * colons are replaced because Windows file names can't contain them.
 */
export function exportFileName(exportedAt: Timestamp): string {
  const stamp = exportedAt.replace(/\.\d+Z$/, 'Z').replaceAll(':', '-')
  return `checkpoint-${stamp}.json`
}

function sortById<T extends { id: string }>(records: readonly T[]): T[] {
  // Plain code-unit comparison (not localeCompare): same order on every device.
  return records.map((r) => ({ ...r })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
