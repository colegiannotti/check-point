// Export: read every record of every table into one export object.
//
// Reads go straight to the tables, not through repos, because export wants
// what is actually stored: soft-deleted records included, and the Settings
// record as saved (no defaults filled in; never saved = empty list).
//
// All tables are read in one read-only transaction: a snapshot. Nothing can be
// written halfway through, so the file never holds, say, an entry whose new
// session was saved after the sessions table had already been read.

import { buildExport, type ExportFile, type ExportTables, type Timestamp } from '../logic'
import type { CheckpointDB } from './db'

export interface ExportOptions {
  /** Time stamped into the file header (ISO UTC). Passed in so tests are repeatable. */
  exportedAt: Timestamp
  /** App version for the header (package.json "version"). */
  appVersion: string
}

export async function exportAll(db: CheckpointDB, { exportedAt, appVersion }: ExportOptions): Promise<ExportFile> {
  const tables: ExportTables = await db.transaction('r', db.tables, async () => ({
    games: await db.games.toArray(),
    playthroughs: await db.playthroughs.toArray(),
    sessions: await db.sessions.toArray(),
    clockReadings: await db.clockReadings.toArray(),
    logEntries: await db.logEntries.toArray(),
    rubricCategories: await db.rubricCategories.toArray(),
    rubricSubcategories: await db.rubricSubcategories.toArray(),
    rubricScores: await db.rubricScores.toArray(),
    settings: await db.settings.toArray(),
  }))
  return buildExport({ tables, exportedAt, appVersion })
}
