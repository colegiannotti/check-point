// src/data: the data-access layer. The only code that talks to IndexedDB
// (through Dexie): database schema and version migrations, and
// create/update/softDelete/get/list for each record type. Stores facts only,
// never derived values. May import from: src/logic. Never from src/ui or React.
// Enforced by the no-restricted-imports override in .oxlintrc.json.
//
// Other folders import from this file ('../data'), not from the files behind it.
export { CheckpointDB, DB_NAME, DB_VERSION } from './db'
export type { TableName, TableRecords } from './db'
export { createRepos, DataIntegrityError, RecordNotFoundError } from './repo'
export type {
  LinkField,
  NewRecord,
  ReadOptions,
  RecordChanges,
  RecordTable,
  Repo,
  RepoOptions,
  Repos,
} from './repo'
export type { EntryEdit, LogEntryCommands, NewEntryInput } from './logEntries'
export type { SessionCommands } from './sessions'
export type { SettingsRepo } from './settings'
export { getAppData } from './appData'
export type { AppData } from './appData'
export { watch } from './watch'
export type { Watched } from './watch'
export { exportAll } from './exportData'
export type { ExportOptions } from './exportData'
export { importJson } from './importData'
export type { ImportSummary } from './importData'
export { isDatabaseEmpty, SAMPLE_CURRENT_GAME_TITLE, seedSampleData } from './sampleData'
export type { SampleDataOptions } from './sampleData'
