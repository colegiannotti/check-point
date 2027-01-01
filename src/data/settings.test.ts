// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, SETTINGS_ID, type Settings } from '../logic'
import { CheckpointDB } from './db'
import { DataIntegrityError, SessionLimitError } from './errors'
import { createRepos, type NewRecord, type Repos } from './repo'

function fakeClock(start = '2026-12-15T12:00:00.000Z') {
  let t = Date.parse(start)
  return () => {
    const stamp = new Date(t).toISOString()
    t += 1000
    return stamp
  }
}

const gameInput: NewRecord<'games'> = {
  title: 'Hollow Knight',
  coverArtUrl: null,
  stage: 'playing',
  upNextPosition: null,
  releaseDate: '2017-02-24',
  dayOne: false,
  completionGoal: 'none',
  trophyProgressPercent: null,
  missableNotes: '',
  reviewText: '',
  tier: null,
  loggingStyle: null,
  endless: false,
  platform: null,
}

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(() => {
  db = new CheckpointDB(`checkpoint-settings-test-${++dbCount}`)
  let n = 0
  repos = createRepos(db, { now: fakeClock(), newId: () => `id-${++n}` })
})

afterEach(async () => {
  await db.delete()
})

describe('settings.get', () => {
  it('returns the defaults on an empty database, without writing anything', async () => {
    expect(await repos.settings.get()).toEqual(DEFAULT_SETTINGS)
    expect(await db.settings.count()).toBe(0)
  })

  it('fills a field missing from an older stored record with its default', async () => {
    // A record as an older app version might have saved it, before sessionMaxMinutes existed.
    const old = {
      id: SETTINGS_ID,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
      pinnedGameId: null,
    } as unknown as Settings
    await db.settings.put(old)
    expect(await repos.settings.get()).toEqual({ sessionMaxMinutes: 240, pinnedGameId: null, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
  })
})

describe('settings.update', () => {
  it('saves a change, creating the one record with the fixed id', async () => {
    const result = await repos.settings.update({ sessionMaxMinutes: 180 })
    expect(result).toEqual({ sessionMaxMinutes: 180, pinnedGameId: null, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
    expect(await repos.settings.get()).toEqual(result)

    const stored = await db.settings.toArray()
    expect(stored).toEqual([
      {
        id: SETTINGS_ID,
        sessionMaxMinutes: 180,
        pinnedGameId: null,
        loggingStyle: 'startEnd',
        weeklyDay: 0,
        weeklyCheckedAt: null,
        createdAt: '2026-12-15T12:00:00.000Z',
        updatedAt: '2026-12-15T12:00:00.000Z',
        deletedAt: null,
      },
    ])
  })

  it('changes the same record on later saves: keeps createdAt and other settings, bumps updatedAt', async () => {
    const game = await repos.games.create(gameInput)
    await repos.settings.update({ sessionMaxMinutes: 180 })
    await repos.settings.update({ pinnedGameId: game.id })

    expect(await repos.settings.get()).toEqual({ sessionMaxMinutes: 180, pinnedGameId: game.id, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null })
    const stored = await db.settings.toArray()
    expect(stored).toHaveLength(1)
    expect(stored[0].createdAt).toBe('2026-12-15T12:00:01.000Z')
    expect(stored[0].updatedAt).toBe('2026-12-15T12:00:02.000Z')
  })

  it('clears the pin with null', async () => {
    const game = await repos.games.create(gameInput)
    await repos.settings.update({ pinnedGameId: game.id })
    expect(await repos.settings.update({ pinnedGameId: null })).toEqual(DEFAULT_SETTINGS)
  })

  it.each([0, -5, 90.5])('refuses a session max of %s and writes nothing', async (max) => {
    await expect(repos.settings.update({ sessionMaxMinutes: max })).rejects.toThrow(DataIntegrityError)
    expect(await db.settings.count()).toBe(0)
  })

  it('saves the logging style, and refuses one that does not exist', async () => {
    expect(await repos.settings.update({ loggingStyle: 'onStop' })).toEqual({ ...DEFAULT_SETTINGS, loggingStyle: 'onStop' })
    await expect(repos.settings.update({ loggingStyle: 'never' as 'onStop' })).rejects.toThrow(DataIntegrityError)
    expect((await repos.settings.get()).loggingStyle).toBe('onStop')
  })

  it('refuses to pin a game that has ended', async () => {
    const game = await repos.games.create(gameInput)
    for (const stage of ['finished', 'dropped'] as const) {
      await repos.games.update(game.id, { stage })
      await expect(repos.settings.update({ pinnedGameId: game.id })).rejects.toThrow(DataIntegrityError)
    }
  })

  it('refuses a pin to a game that does not exist', async () => {
    await expect(repos.settings.update({ pinnedGameId: 'no-such-game' })).rejects.toThrow(DataIntegrityError)
    expect(await db.settings.count()).toBe(0)
  })

  it('refuses a pin to a deleted game', async () => {
    const game = await repos.games.create(gameInput)
    await repos.games.softDelete(game.id)
    await expect(repos.settings.update({ pinnedGameId: game.id })).rejects.toThrow(DataIntegrityError)
  })

  it('still saves other settings when the existing pin points at a since-deleted game', async () => {
    const game = await repos.games.create(gameInput)
    await repos.settings.update({ pinnedGameId: game.id })
    await repos.games.softDelete(game.id)
    // The pin stays stored (the current-game rule ignores it); other changes still work.
    expect(await repos.settings.update({ sessionMaxMinutes: 120 })).toEqual({
      sessionMaxMinutes: 120,
      pinnedGameId: game.id,
      loggingStyle: 'startEnd',
      weeklyDay: 0,
      weeklyCheckedAt: null,
    })
  })

  it('refuses bookkeeping or unknown fields', async () => {
    const bad = [{ id: 'x' }, { updatedAt: 'x' }, { theme: 'dark' }] as unknown as Partial<Settings>[]
    for (const changes of bad) {
      await expect(repos.settings.update(changes)).rejects.toThrow(DataIntegrityError)
    }
    expect(await db.settings.count()).toBe(0)
  })

  it('refuses a session max that would close the running session at once, and writes nothing', async () => {
    const game = await repos.games.create({ ...gameInput, stage: 'backlog' })
    await repos.games.startPlaying(game.id)
    const [playthrough] = await repos.playthroughs.list()
    const session = await repos.sessions.create({
      playthroughId: playthrough.id, startedAt: '2026-12-15T09:00:00.000Z', endedAt: null, endState: 'known', stillPlayingAt: null,
    })
    await expect(repos.settings.update({ sessionMaxMinutes: 120 })).rejects.toThrow(SessionLimitError)
    expect(await db.settings.count()).toBe(0)
    expect((await repos.sessions.get(session.id))?.endedAt).toBeNull()

    expect(await repos.settings.update({ sessionMaxMinutes: 300 })).toMatchObject({ sessionMaxMinutes: 300 })
  })
})
