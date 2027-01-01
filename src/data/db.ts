// The on-device database: one IndexedDB database, opened through Dexie.
//
// IndexedDB is the browser's built-in database (on iPhone it's Safari's).
// Dexie is a thin wrapper that gives it promises, typed tables and versioned
// schema migrations. Only src/data talks to it; UI code goes through repo.ts.
//
// Schema changes: never edit the version(1) block once it has shipped to the
// phone. Add a version(2) block with an upgrade function instead, bump
// DB_VERSION, and bump the export schemaVersion with an import migration
// (CLAUDE.md, Gotchas). On-device data is the only copy until sync exists.

import { Dexie, type EntityTable } from 'dexie'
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
} from '../logic'

/** Current schema version. Bump EXPORT_SCHEMA_VERSION (src/logic/exportImport.ts) with it; a test checks they match. */
export const DB_VERSION = 9

/** Default database name. Tests pass a unique name so each gets an empty database. */
export const DB_NAME = 'checkpoint'

/**
 * Indexes per table, in Dexie's schema syntax. The first entry is the primary
 * key: plain `id` means "I supply the key" (a UUID); `++id` would be an
 * auto-increment counter, which we never use (two devices would both make id 7).
 * The rest are secondary indexes: every parent link, so "all sessions of this
 * playthrough" is a direct lookup, plus fields we'll sort or filter by.
 *
 * deletedAt is deliberately not indexed: IndexedDB leaves records whose
 * indexed value is null out of that index, so it would skip exactly the live
 * records. Filtering soft-deleted records in code is instant at this size.
 * Only indexed fields go here; the other fields are stored all the same.
 */
export const SCHEMA_V1 = {
  games: 'id, stage',
  playthroughs: 'id, gameId',
  sessions: 'id, playthroughId, startedAt',
  clockReadings: 'id, playthroughId, sessionId, takenAt',
  logEntries: 'id, gameId, playthroughId, sessionId, loggedAt',
  rubricCategories: 'id',
  rubricSubcategories: 'id, categoryId',
  rubricScores: 'id, gameId, subcategoryId',
  settings: 'id',
} as const

/** Which record type each table holds. The repo layer is typed from this. */
export interface TableRecords {
  games: Game
  playthroughs: Playthrough
  sessions: Session
  clockReadings: ClockReading
  logEntries: LogEntry
  rubricCategories: RubricCategory
  rubricSubcategories: RubricSubcategory
  rubricScores: RubricScore
  settings: Settings
}

export type TableName = keyof TableRecords

export class CheckpointDB extends Dexie {
  games!: EntityTable<Game, 'id'>
  playthroughs!: EntityTable<Playthrough, 'id'>
  sessions!: EntityTable<Session, 'id'>
  clockReadings!: EntityTable<ClockReading, 'id'>
  logEntries!: EntityTable<LogEntry, 'id'>
  rubricCategories!: EntityTable<RubricCategory, 'id'>
  rubricSubcategories!: EntityTable<RubricSubcategory, 'id'>
  rubricScores!: EntityTable<RubricScore, 'id'>
  settings!: EntityTable<Settings, 'id'>

  constructor(name: string = DB_NAME) {
    super(name)
    this.version(1).stores(SCHEMA_V1)
    // v2 (P1.6): sessions gain stillPlayingAt (last "Yes, still playing" tap).
    // No index changes; existing sessions get null (never confirmed).
    this.version(2)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('sessions')
          .toCollection()
          .modify((session: Record<string, unknown>) => {
            if (session.stillPlayingAt === undefined) session.stillPlayingAt = null
          }),
      )
    // v3 (P2.17): endState replaces autoClosed. An end time nobody had checked
    // still waits to be checked. No index changes.
    this.version(3)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('sessions')
          .toCollection()
          .modify((session: Record<string, unknown>) => {
            session.endState = session.autoClosed === true ? 'unchecked' : 'known'
            delete session.autoClosed
          }),
      )
    // v4 (P2.18): notes gain doneAt. Nothing was marked done before. No index changes.
    this.version(4)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('logEntries')
          .toCollection()
          .modify((entry: Record<string, unknown>) => {
            if (entry.doneAt === undefined) entry.doneAt = null
          }),
      )
    // v5 (P2.19): games and settings gain loggingStyle. Games follow the
    // setting, which stays Start and End. No index changes.
    this.version(5)
      .stores(SCHEMA_V1)
      .upgrade(async (tx) => {
        const fill = (table: string, loggingStyle: string | null) =>
          tx
            .table(table)
            .toCollection()
            .modify((record: Record<string, unknown>) => {
              if (record.loggingStyle === undefined) record.loggingStyle = loggingStyle
            })
        await fill('games', null)
        await fill('settings', 'startEnd')
      })
    // v6 (P4a.1): games gain endless; none was marked before. The new stage
    // 'onBreak' needs no change to stored games. No index changes.
    this.version(6)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('games')
          .toCollection()
          .modify((game: Record<string, unknown>) => {
            if (game.endless === undefined) game.endless = false
          }),
      )
    // v7 (P4a.4): games gain platform. Only playthroughs had one before, and
    // those keep theirs. No index changes.
    this.version(7)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('games')
          .toCollection()
          .modify((game: Record<string, unknown>) => {
            if (game.platform === undefined) game.platform = null
          }),
      )
    // v8 (P2.22): settings gain the weekly check-in, on Sunday and never done.
    // The new logging style and clock reading source 'weekly' need no change to
    // stored records. No index changes.
    this.version(8)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('settings')
          .toCollection()
          .modify((settings: Record<string, unknown>) => {
            if (settings.weeklyDay === undefined) settings.weeklyDay = 0
            if (settings.weeklyCheckedAt === undefined) settings.weeklyCheckedAt = null
          }),
      )
    // v9 (P4a.11): playthroughs gain endedOn, a rough end date; the exact ones
    // stay. startedAt may be null from here on. No index changes.
    this.version(9)
      .stores(SCHEMA_V1)
      .upgrade((tx) =>
        tx
          .table('playthroughs')
          .toCollection()
          .modify((run: Record<string, unknown>) => {
            if (run.endedOn === undefined) run.endedOn = null
          }),
      )
  }
}
