// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXPORT_SCHEMA_VERSION, EXPORT_TABLE_NAMES, exportToJson, ImportError } from '../logic'
import { CheckpointDB } from './db'
import { exportAll } from './exportData'
import { importJson } from './importData'
import { createRepos, type Repos } from './repo'
import { seedEverything } from './testSeed'

/** 2026-12-16 at hh:mm UTC. */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 16, hh, mm)).toISOString()
const clock = { time: at(12) }

let dbCount = 0
const opened: CheckpointDB[] = []
let source: CheckpointDB
let repos: Repos

/** A fresh, empty database with a unique name (deleted after the test). */
function freshDb(): CheckpointDB {
  const db = new CheckpointDB(`checkpoint-import-test-${++dbCount}`)
  opened.push(db)
  return db
}

beforeEach(() => {
  clock.time = at(12)
  source = freshDb()
  let n = 0
  repos = createRepos(source, { now: () => clock.time, newId: () => `id-${String(++n).padStart(2, '0')}` })
})

afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()))
})

const exportText = async (db: CheckpointDB, exportedAt = at(23)) =>
  exportToJson(await exportAll(db, { exportedAt, appVersion: '0.0.0' }))

describe('round trip', () => {
  it('export → import into an empty DB → export again gives the same file, except exportedAt', async () => {
    await seedEverything(repos, clock, at)
    const first = await exportText(source, at(23))

    const target = freshDb()
    await importJson(target, first)
    const second = await exportText(target, at(23, 30))

    expect(second).not.toBe(first) // exportedAt differs...
    const withoutTime = (text: string) => ({ ...JSON.parse(text), exportedAt: null })
    expect(withoutTime(second)).toEqual(withoutTime(first)) // ...and nothing else does.
  })

  it('the imported data works with the app: repos read it and soft deletes stay deleted', async () => {
    const seeded = await seedEverything(repos, clock, at)
    const target = freshDb()
    await importJson(target, await exportText(source))
    const imported = createRepos(target, { now: () => at(23) })

    expect((await imported.games.list()).map((g) => g.title)).toEqual(['Final Fantasy VII'])
    expect(await imported.games.get(seeded.dropped.id)).toBeUndefined()
    expect(await imported.settings.get()).toEqual({ sessionMaxMinutes: 180, pinnedGameId: null, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
  })
})

describe('importJson', () => {
  it('replaces all existing data and returns record counts', async () => {
    await seedEverything(repos, clock, at)
    const target = freshDb()
    await createRepos(target).games.create({
      title: 'Old game, should vanish',
      coverArtUrl: null,
      stage: 'backlog',
      upNextPosition: null,
      releaseDate: null,
      dayOne: false,
      completionGoal: 'none',
      trophyProgressPercent: null,
      missableNotes: '',
      reviewText: '',
      tier: null,
      loggingStyle: null,
      endless: false,
      platform: null,
    })

    const summary = await importJson(target, await exportText(source))

    expect((await target.games.toArray()).map((g) => g.title).sort()).toEqual(['Deleted Game', 'Final Fantasy VII'])
    for (const name of EXPORT_TABLE_NAMES) {
      expect(summary[name], name).toBe(await source.table(name).count())
    }
  })

  it('importing an empty export empties the database', async () => {
    await seedEverything(repos, clock, at)
    await importJson(source, await exportText(freshDb()))
    for (const name of EXPORT_TABLE_NAMES) expect(await source.table(name).count(), name).toBe(0)
  })

  it('refuses a file from a newer app version and leaves the data untouched', async () => {
    await seedEverything(repos, clock, at)
    const before = await exportText(source)
    const newer = JSON.stringify({ ...JSON.parse(before), schemaVersion: EXPORT_SCHEMA_VERSION + 1 })

    const target = freshDb()
    await importJson(target, before)
    await expect(importJson(target, newer)).rejects.toThrow(/newer version of Checkpoint/)
    await expect(importJson(target, newer)).rejects.toBeInstanceOf(ImportError)
    expect(await exportText(target)).toBe(before)
  })

  it('refuses an invalid file and leaves the data untouched', async () => {
    await seedEverything(repos, clock, at)
    const before = await exportText(source)
    const broken = JSON.parse(before)
    broken.tables.sessions[0].startedAt = 'last night'
    await expect(importJson(source, JSON.stringify(broken))).rejects.toBeInstanceOf(ImportError)
    expect(await exportText(source)).toBe(before)
  })

  it('imports a schema v1 file (sessions without stillPlayingAt, with autoClosed)', async () => {
    await seedEverything(repos, clock, at)
    const v1 = JSON.parse(await exportText(source))
    v1.schemaVersion = 1
    for (const s of v1.tables.sessions) {
      delete s.stillPlayingAt
      delete s.endState
      s.autoClosed = true
    }
    for (const e of v1.tables.logEntries) delete e.doneAt

    const target = freshDb()
    await importJson(target, JSON.stringify(v1))
    const sessions = await target.sessions.toArray()
    expect(sessions.length).toBeGreaterThan(0)
    for (const s of sessions) expect(s).toMatchObject({ stillPlayingAt: null, endState: 'unchecked' })
  })
})
