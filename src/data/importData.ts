// Import: replace everything in the database with the contents of an export file.
//
// v1 import replaces all data (SPEC: Export and import); merging comes with sync.
// The file is fully checked first (parseImport in src/logic), so a bad file
// throws ImportError before the database is touched. Then every table is
// cleared and refilled in one read-write transaction: if anything fails
// halfway, IndexedDB rolls the whole thing back and the old data stays.
//
// Records go straight into the tables, not through repos: they are restored
// exactly as exported (timestamps, soft deletes and all), and parseImport has
// already applied the same link rules the repos would.
//
// Asking "are you sure?" and saving a backup of the current data first
// (exportAll) are the Settings screen's job (BackupSection).

import { EXPORT_TABLE_NAMES, parseImport, type ExportTables } from '../logic'
import type { CheckpointDB } from './db'

/** How many records each table holds after the import, e.g. for "Imported 12 games". */
export type ImportSummary = Record<keyof ExportTables, number>

export async function importJson(db: CheckpointDB, fileText: string): Promise<ImportSummary> {
  const file = parseImport(fileText) // throws ImportError; nothing written yet
  await db.transaction('rw', db.tables, async () => {
    for (const name of EXPORT_TABLE_NAMES) {
      await db.table(name).clear()
      await db.table(name).bulkAdd(file.tables[name])
    }
  })
  const summary = {} as ImportSummary
  for (const name of EXPORT_TABLE_NAMES) summary[name] = file.tables[name].length
  return summary
}
