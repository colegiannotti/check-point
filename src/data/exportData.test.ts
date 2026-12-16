// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXPORT_SCHEMA_VERSION, EXPORT_TABLE_NAMES, SETTINGS_ID } from '../logic'
import { CheckpointDB, DB_VERSION } from './db'
import { exportAll } from './exportData'
import { createRepos, type Repos } from './repo'
import { seedEverything } from './testSeed'

/** 2026-12-16 at hh:mm UTC. */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 16, hh, mm)).toISOString()
const clock = { time: at(12) }

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(() => {
  clock.time = at(12)
  db = new CheckpointDB(`checkpoint-export-test-${++dbCount}`)
  let n = 0
  repos = createRepos(db, { now: () => clock.time, newId: () => `id-${String(++n).padStart(2, '0')}` })
})

afterEach(async () => {
  await db.delete()
})

const EXPORT_OPTIONS = { exportedAt: at(23), appVersion: '0.0.0' }

describe('exportAll', () => {
  it('exports every record of every table, soft-deleted ones included, exactly as stored', async () => {
    const seeded = await seedEverything(repos, clock, at)
    const file = await exportAll(db, EXPORT_OPTIONS)

    expect(file).toMatchObject({
      format: 'checkpoint-export',
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: at(23),
      appVersion: '0.0.0',
    })
    // Every table, compared with what the database holds (deleted records included).
    for (const name of EXPORT_TABLE_NAMES) {
      const stored = await db.table(name).toArray()
      expect(stored.length, name).toBeGreaterThan(0)
      expect(file.tables[name], name).toEqual(expect.arrayContaining(stored))
      expect(file.tables[name].length, name).toBe(stored.length)
    }
    // The soft-deleted records are there, still marked deleted.
    expect(file.tables.games.find((g) => g.id === seeded.dropped.id)?.deletedAt).toBe(at(13))
    expect(file.tables.logEntries.find((e) => e.id === seeded.deletedEntry.id)?.deletedAt).toBe(at(13))
    expect(file.tables.clockReadings.find((r) => r.id === seeded.noSessionReading.id)).toMatchObject({
      sessionId: null,
      deletedAt: at(13),
    })
    // Settings as stored, with its fixed id.
    expect(file.tables.settings).toEqual([expect.objectContaining({ id: SETTINGS_ID, sessionMaxMinutes: 180 })])
  })

  it('exports an empty database as empty tables, with no made-up settings record', async () => {
    const file = await exportAll(db, EXPORT_OPTIONS)
    for (const name of EXPORT_TABLE_NAMES) expect(file.tables[name], name).toEqual([])
  })

  it('gives the same file for the same data', async () => {
    await seedEverything(repos, clock, at)
    expect(await exportAll(db, EXPORT_OPTIONS)).toEqual(await exportAll(db, EXPORT_OPTIONS))
  })
})

describe('export format guards', () => {
  it('exports every table the database has, and no others', () => {
    // Fails when a table is added to db.ts but not to the export (or the reverse).
    const dbTables = db.tables.map((t) => t.name).sort()
    expect([...EXPORT_TABLE_NAMES].sort()).toEqual(dbTables)
  })

  it('export schemaVersion matches the Dexie schema version', () => {
    // Fails when DB_VERSION is bumped without bumping EXPORT_SCHEMA_VERSION
    // (and adding the import migration that goes with it). CLAUDE.md, Gotchas.
    expect(EXPORT_SCHEMA_VERSION).toBe(DB_VERSION)
  })
})
