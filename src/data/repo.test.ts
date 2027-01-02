// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb)
// before Dexie looks for it. Same code paths as the phone, minus the disk.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Game } from '../logic'
import { CheckpointDB, DB_VERSION } from './db'
import {
  createRepos,
  DataIntegrityError,
  RecordNotFoundError,
  type NewRecord,
  type Repos,
} from './repo'

// A fake clock: each call is one second after the last, so "update bumps
// updatedAt" is checkable and every run gets the same timestamps.
function fakeClock(start = '2026-12-15T12:00:00.000Z') {
  let t = Date.parse(start)
  return () => {
    const stamp = new Date(t).toISOString()
    t += 1000
    return stamp
  }
}

function fakeIds() {
  let n = 0
  return () => `id-${++n}`
}

const gameInput = (title = 'Final Fantasy VII'): NewRecord<'games'> => ({
  title,
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: '1997',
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

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(async () => {
  db = new CheckpointDB(`checkpoint-test-${++dbCount}`) // fresh, empty database per test
  repos = createRepos(db, { now: fakeClock(), newId: fakeIds() })
})

afterEach(async () => {
  await db.delete()
})

// Small builders for a game with one playthrough and one open session.
async function seedRun() {
  const game = await repos.games.create(gameInput())
  const playthrough = await repos.playthroughs.create({
    gameId: game.id,
    platform: 'PS5',
    label: '',
    startedAt: '2026-12-01T20:00:00.000Z',
    endedAt: null,
    endedOn: null, outcome: null,
  })
  const session = await repos.sessions.create({
    playthroughId: playthrough.id,
    startedAt: '2026-12-15T11:00:00.000Z',
    endedAt: null,
    endState: 'known',
    stillPlayingAt: null,
  })
  return { game, playthrough, session }
}

function entryInput(
  gameId: string,
  playthroughId: string | null,
  sessionId: string | null,
  text = 'Boss fight was tough',
): NewRecord<'logEntries'> {
  return { gameId, playthroughId, sessionId, loggedAt: '2026-12-15T19:30:00.000Z', text, type: null, doneAt: null }
}

describe('database', () => {
  it('opens at schema version 9 with one table per record type', async () => {
    await db.open()
    expect(DB_VERSION).toBe(9)
    expect(db.verno).toBe(DB_VERSION)
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'clockReadings',
      'games',
      'logEntries',
      'playthroughs',
      'rubricCategories',
      'rubricScores',
      'rubricSubcategories',
      'sessions',
      'settings',
    ])
  })
})

describe('create and read', () => {
  it('fills in id and timestamps, and reads back the same record', async () => {
    const game = await repos.games.create(gameInput())
    expect(game).toMatchObject({
      id: 'id-1',
      createdAt: '2026-12-15T12:00:00.000Z',
      updatedAt: '2026-12-15T12:00:00.000Z',
      deletedAt: null,
      title: 'Final Fantasy VII',
    })
    expect(await repos.games.get(game.id)).toEqual(game)
    expect(await repos.games.list()).toEqual([game])
  })

  it('uses a UUID and the real clock by default', async () => {
    const real = createRepos(db)
    const game = await real.games.create(gameInput())
    expect(game.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(new Date(game.createdAt).toISOString()).toBe(game.createdAt)
  })

  it('refuses bookkeeping fields from the caller', async () => {
    const sneaky = { ...gameInput(), id: 'my-id' } as unknown as NewRecord<'games'>
    await expect(repos.games.create(sneaky)).rejects.toThrow(DataIntegrityError)
  })

  it('returns undefined for an unknown id', async () => {
    expect(await repos.games.get('nope')).toBeUndefined()
  })

  it('listBy finds children by their parent link', async () => {
    const { game, playthrough } = await seedRun()
    const other = await repos.games.create(gameInput('Nine Sols'))
    await repos.playthroughs.create({ gameId: other.id, platform: null, label: '', startedAt: '2026-12-02T20:00:00.000Z', endedAt: null, endedOn: null, outcome: null })
    expect((await repos.playthroughs.listBy('gameId', game.id)).map((p) => p.id)).toEqual([playthrough.id])
  })
})

describe('update', () => {
  it('bumps updatedAt, keeps id and createdAt, and saves the change', async () => {
    const game = await repos.games.create(gameInput())
    const updated = await repos.games.update(game.id, { stage: 'finished', tier: 'A' })
    expect(updated.id).toBe(game.id)
    expect(updated.createdAt).toBe(game.createdAt)
    expect(updated.updatedAt > game.updatedAt).toBe(true)
    expect(await repos.games.get(game.id)).toEqual(updated)
    expect(updated).toMatchObject({ stage: 'finished', tier: 'A', title: 'Final Fantasy VII' })
  })

  it('refuses a missing or soft-deleted record', async () => {
    await expect(repos.games.update('nope', { title: 'x' })).rejects.toThrow(RecordNotFoundError)
    const game = await repos.games.create(gameInput())
    await repos.games.softDelete(game.id)
    await expect(repos.games.update(game.id, { title: 'x' })).rejects.toThrow(RecordNotFoundError)
  })

  it('refuses bookkeeping fields and parent links that are fixed after create', async () => {
    const { playthrough } = await seedRun()
    const other = await repos.games.create(gameInput('Nine Sols'))
    const badBase = { createdAt: '2000-01-01T00:00:00.000Z' } as unknown as Parameters<Repos['games']['update']>[1]
    await expect(repos.games.update(other.id, badBase)).rejects.toThrow(DataIntegrityError)
    const moveRun = { gameId: other.id } as unknown as Parameters<Repos['playthroughs']['update']>[1]
    await expect(repos.playthroughs.update(playthrough.id, moveRun)).rejects.toThrow(/can't change/)
  })
})

describe('soft delete and restore', () => {
  it('hides the record but keeps it in the table', async () => {
    const game = await repos.games.create(gameInput())
    await repos.games.softDelete(game.id)

    expect(await repos.games.get(game.id)).toBeUndefined()
    expect(await repos.games.list()).toEqual([])

    const kept = await repos.games.get(game.id, { includeDeleted: true })
    expect(kept?.deletedAt).not.toBeNull()
    expect(await repos.games.list({ includeDeleted: true })).toHaveLength(1)
    expect(await db.games.count()).toBe(1) // still physically there
  })

  it('restore brings it back', async () => {
    const game = await repos.games.create(gameInput())
    await repos.games.softDelete(game.id)
    await repos.games.restore(game.id)
    expect((await repos.games.get(game.id))?.deletedAt).toBeNull()
  })

  it('refuses to delete something already deleted or missing', async () => {
    const game = await repos.games.create(gameInput())
    await repos.games.softDelete(game.id)
    await expect(repos.games.softDelete(game.id)).rejects.toThrow(RecordNotFoundError)
    await expect(repos.games.softDelete('nope')).rejects.toThrow(RecordNotFoundError)
  })
})

describe('link checks', () => {
  it('refuses a link to a record that does not exist', async () => {
    await expect(
      repos.playthroughs.create({ gameId: 'ghost', platform: null, label: '', startedAt: '2026-12-01T20:00:00.000Z', endedAt: null, endedOn: null, outcome: null }),
    ).rejects.toThrow(DataIntegrityError)
  })

  it('refuses a link to a soft-deleted record', async () => {
    const game = await repos.games.create(gameInput())
    await repos.games.softDelete(game.id)
    await expect(repos.logEntries.create(entryInput(game.id, null, null))).rejects.toThrow(/deleted/)
  })

  it('accepts a log entry with no playthrough and no session', async () => {
    const game = await repos.games.create(gameInput())
    const entry = await repos.logEntries.create(entryInput(game.id, null, null, 'Trailer looks great'))
    expect(entry.playthroughId).toBeNull()
  })

  it("refuses a log entry whose playthrough belongs to another game", async () => {
    const { playthrough } = await seedRun()
    const other = await repos.games.create(gameInput('Nine Sols'))
    await expect(repos.logEntries.create(entryInput(other.id, playthrough.id, null))).rejects.toThrow(
      /belongs to game/,
    )
  })

  it('checks the same rule when an entry is edited', async () => {
    const { game, playthrough } = await seedRun()
    const other = await repos.games.create(gameInput('Nine Sols'))
    const entry = await repos.logEntries.create(entryInput(game.id, playthrough.id, null))
    await expect(repos.logEntries.update(entry.id, { gameId: other.id })).rejects.toThrow(/belongs to game/)
    // Moving the note to the other game works once it leaves the playthrough too.
    const moved = await repos.logEntries.update(entry.id, { gameId: other.id, playthroughId: null })
    expect(moved.gameId).toBe(other.id)
  })

  it("refuses an entry's session from another playthrough, or a session without a playthrough", async () => {
    const { game, session } = await seedRun()
    const run2 = await repos.playthroughs.create({ gameId: game.id, platform: 'Switch 2', label: 'NG+', startedAt: '2026-12-10T20:00:00.000Z', endedAt: null, endedOn: null, outcome: null })
    await expect(repos.logEntries.create(entryInput(game.id, run2.id, session.id))).rejects.toThrow(
      /belongs to playthrough/,
    )
    await expect(repos.logEntries.create(entryInput(game.id, null, session.id))).rejects.toThrow(
      /belongs to playthrough/,
    )
  })

  it("refuses a clock reading whose session is from another playthrough", async () => {
    const { game, session } = await seedRun()
    const run2 = await repos.playthroughs.create({ gameId: game.id, platform: null, label: '', startedAt: '2026-12-10T20:00:00.000Z', endedAt: null, endedOn: null, outcome: null })
    await expect(
      repos.clockReadings.record({ playthroughId: run2.id, sessionId: session.id, inGameMinutes: 60, takenAt: '2026-12-15T11:00:00.000Z', source: 'sessionStart' }),
    ).rejects.toThrow(/belongs to playthrough/)
    const noSession = await repos.clockReadings.record({ playthroughId: run2.id, sessionId: null, inGameMinutes: 60, takenAt: '2026-12-15T11:00:00.000Z', source: 'manual' })
    expect(noSession.sessionId).toBeNull()
  })

  it('allows only one live score per game and subcategory', async () => {
    const game = await repos.games.create(gameInput())
    const cat = await repos.rubricCategories.create({ name: 'Gameplay', displayOrder: 1 })
    const sub = await repos.rubricSubcategories.create({ categoryId: cat.id, name: 'Fun', maxPoints: 10, displayOrder: 1 })
    const score = await repos.rubricScores.create({ gameId: game.id, subcategoryId: sub.id, points: 8, maxPointsAtScoring: 10 })
    const again = { gameId: game.id, subcategoryId: sub.id, points: 9, maxPointsAtScoring: 10 }

    await expect(repos.rubricScores.create(again)).rejects.toThrow(/already has score/)
    expect((await repos.rubricScores.update(score.id, { points: 9 })).points).toBe(9) // editing itself is fine

    // After deleting the old score a new one is allowed, and then the old one can't come back.
    await repos.rubricScores.softDelete(score.id)
    await repos.rubricScores.create(again)
    await expect(repos.rubricScores.restore(score.id)).rejects.toThrow(/already has score/)
  })

  it('writes nothing when a check fails', async () => {
    await expect(repos.logEntries.create(entryInput('ghost', null, null))).rejects.toThrow()
    expect(await db.logEntries.count()).toBe(0)
  })
})

describe('cascade soft delete', () => {
  async function seedFull() {
    const run = await seedRun()
    const reading = await repos.clockReadings.record({ playthroughId: run.playthrough.id, sessionId: run.session.id, inGameMinutes: 1930, takenAt: '2026-12-15T11:00:00.000Z', source: 'sessionStart' })
    const entry = await repos.logEntries.create(entryInput(run.game.id, run.playthrough.id, run.session.id))
    const looseNote = await repos.logEntries.create(entryInput(run.game.id, null, null, 'Want to replay on hard'))
    const cat = await repos.rubricCategories.create({ name: 'Story', displayOrder: 1 })
    const sub = await repos.rubricSubcategories.create({ categoryId: cat.id, name: 'Writing', maxPoints: 10, displayOrder: 1 })
    const score = await repos.rubricScores.create({ gameId: run.game.id, subcategoryId: sub.id, points: 9, maxPointsAtScoring: 10 })
    return { ...run, reading, entry, looseNote, cat, sub, score }
  }

  it('deleting a game hides everything that belongs to it, with one stamp', async () => {
    const s = await seedFull()
    await repos.games.softDelete(s.game.id)

    expect(await repos.playthroughs.list()).toEqual([])
    expect(await repos.sessions.list()).toEqual([])
    expect(await repos.clockReadings.list()).toEqual([])
    expect(await repos.logEntries.list()).toEqual([])
    expect(await repos.rubricScores.list()).toEqual([])
    // The rubric itself is not the game's, so it stays.
    expect(await repos.rubricSubcategories.list()).toHaveLength(1)

    const stamp = (await repos.games.get(s.game.id, { includeDeleted: true }))?.deletedAt
    const sessions = await repos.sessions.list({ includeDeleted: true })
    expect(sessions[0].deletedAt).toBe(stamp)
  })

  it('restoring the game brings the whole batch back', async () => {
    const s = await seedFull()
    await repos.games.softDelete(s.game.id)
    await repos.games.restore(s.game.id)

    expect(await repos.playthroughs.list()).toHaveLength(1)
    expect(await repos.sessions.list()).toHaveLength(1)
    expect(await repos.clockReadings.list()).toHaveLength(1)
    expect(await repos.logEntries.list()).toHaveLength(2)
    expect(await repos.rubricScores.list()).toHaveLength(1)
  })

  it('a child deleted on its own earlier stays deleted after the parent is restored', async () => {
    const s = await seedFull()
    await repos.logEntries.softDelete(s.entry.id) // deleted by hand first
    await repos.games.softDelete(s.game.id)
    await repos.games.restore(s.game.id)

    expect((await repos.logEntries.list()).map((e) => e.id)).toEqual([s.looseNote.id])
  })

  it('deleting a playthrough hides its sessions, readings and entries, but not the game or its loose notes', async () => {
    const s = await seedFull()
    await repos.playthroughs.softDelete(s.playthrough.id)

    expect(await repos.games.list()).toHaveLength(1)
    expect(await repos.sessions.list()).toEqual([])
    expect(await repos.clockReadings.list()).toEqual([])
    expect((await repos.logEntries.list()).map((e) => e.id)).toEqual([s.looseNote.id])
  })

  it("can't restore a child while its parent is deleted", async () => {
    const s = await seedFull()
    await repos.games.softDelete(s.game.id)
    await expect(repos.playthroughs.restore(s.playthrough.id)).rejects.toThrow(DataIntegrityError)
  })

  it('deleting a session keeps its entries and readings, which can still be edited', async () => {
    const s = await seedFull()
    await repos.sessions.softDelete(s.session.id)

    const entry = await repos.logEntries.get(s.entry.id)
    expect(entry?.sessionId).toBe(s.session.id) // link kept; readers treat a deleted session as "no session"
    expect(await repos.clockReadings.list()).toHaveLength(1)

    const edited = await repos.logEntries.update(s.entry.id, { text: 'Boss fight was very tough' })
    expect(edited.text).toBe('Boss fight was very tough')
    await repos.logEntries.softDelete(s.entry.id)
    await repos.logEntries.restore(s.entry.id) // undo still works
    // But pointing a note at the deleted session is refused.
    await expect(repos.logEntries.update(s.looseNote.id, { playthroughId: s.playthrough.id, sessionId: s.session.id })).rejects.toThrow(/deleted/)
  })

  it('deleting a rubric category hides its subcategories but leaves scores alone', async () => {
    const s = await seedFull()
    await repos.rubricCategories.softDelete(s.cat.id)
    expect(await repos.rubricSubcategories.list()).toEqual([])
    expect(await repos.rubricScores.list()).toHaveLength(1)
  })
})

// Compile-time checks: these lines must not compile.
export function typeChecks(r: Repos, g: Game) {
  // @ts-expect-error: id is set by the data layer
  void r.games.create({ ...gameInput(), id: 'x' })
  // @ts-expect-error: a playthrough can't move to another game
  void r.playthroughs.update('x', { gameId: g.id })
  // @ts-expect-error: listBy only takes link fields
  void r.games.listBy('title', 'x')
}
