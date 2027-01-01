// src/data: the data-access layer. The only code that talks to IndexedDB
// (through Dexie): database schema and version migrations, and
// create/update/softDelete/get/list for each record type. Stores facts only,
// never derived values. May import from: src/logic. Never from src/ui or React.
// Enforced by the no-restricted-imports override in .oxlintrc.json.
//
// Other folders import from this file ('../data'), not from the files behind it.
export { CheckpointDB, DB_NAME, DB_VERSION } from './db'
export type { TableName, TableRecords } from './db'
export { ClockDoubtError, createRepos, DataIntegrityError, RecordNotFoundError } from './repo'
export { LengthDoubtError, SameTitleError, SessionLimitError } from './errors'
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
export type { ClockOptions, ClockReadingCommands, ClockReadingsRepo } from './clockReadings'
export type { CheckpointCommands, SavedCheckpoint } from './checkpoints'
export type { SavedWeekly, WeeklyCommands } from './weekly'
export type { AddedGame, GameCommands, StageMove } from './games'
export type { EntryEdit, LogEntryCommands, NewEntryInput } from './logEntries'
export type { FinishedStop, SessionCommands, UntimedSession } from './sessions'
export type { SettingsRepo } from './settings'
export { createDraftStore } from './drafts'
export type { DraftStorage, DraftStore } from './drafts'
export { getAppData } from './appData'
export type { AppData } from './appData'
export { protectStorage } from './storageProtection'
export type { StorageProtection } from './storageProtection'
export { watch } from './watch'
export type { Watched } from './watch'
export { exportAll } from './exportData'
export type { ExportOptions } from './exportData'
export { importJson } from './importData'
export type { ImportSummary } from './importData'
export {
  isDatabaseEmpty,
  resetSampleData,
  SAMPLE_CURRENT_GAME_TITLE,
  SAMPLE_UP_NEXT_TITLE,
  SAMPLE_VARIANTS,
  seedSampleData,
} from './sampleData'
export type { ResetSampleDataOptions, SampleDataOptions, SampleVariant } from './sampleData'
export { createAutoBackup } from './autoBackup'
export type { AutoBackup, AutoBackupStatus, BackupResult } from './autoBackup'
export { createDropbox } from './dropbox'
