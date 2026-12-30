// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { currentGameId, type LifecycleStage } from '../logic'
import { CheckpointDB } from './db'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import { createRepos, type Repos } from './repo'

const T0 = '2026-12-15T10:00:00.000Z'
const NOW = '2026-12-15T19:00:00.000Z'
const clock = { time: T0 }

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(() => {
  clock.time = T0
  let n = 0
  db = new CheckpointDB(`checkpoint-games-test-${++dbCount}`)
  repos = createRepos(db, { now: () => clock.time, newId: () => `id-${++n}` })
})

afterEach(async () => {
  await db.delete()
})

function newGame(title: string, stage: LifecycleStage, upNextPosition: number | null = null) {
  return repos.games.create({
    title,
    coverArtUrl: null,
    stage,
    upNextPosition,
    releaseDate: null,
    dayOne: false,
    completionGoal: 'none',
    trophyProgressPercent: null,
    missableNotes: '',
    reviewText: '',
    tier: null,
    loggingStyle: null,
  })
}

async function loadAll() {
  return {
    games: await repos.games.list(),
    playthroughs: await repos.playthroughs.list(),
    sessions: await repos.sessions.list(),
    entries: await repos.logEntries.list(),
    clockReadings: await repos.clockReadings.list(),
    pinnedGameId: (await repos.settings.get()).pinnedGameId,
  }
}

describe('repos.games.startPlaying', () => {
  it('moves the game to playing, leaves the queue, opens a playthrough now, and makes it current', async () => {
    const bg3 = await newGame("Baldur's Gate 3", 'upNext', 1)
    const other = await newGame('Hades II', 'upNext', 2)
    clock.time = NOW

    const game = await repos.games.startPlaying(bg3.id)

    expect(game).toMatchObject({ stage: 'playing', upNextPosition: null, updatedAt: NOW })
    const playthroughs = await repos.playthroughs.list()
    expect(playthroughs).toHaveLength(1)
    expect(playthroughs[0]).toMatchObject({ gameId: bg3.id, platform: null, startedAt: NOW, endedAt: null })
    expect((await repos.games.get(other.id))?.upNextPosition).toBe(2)
    expect(currentGameId(await loadAll())).toBe(bg3.id)
  })

  it('makes the new game current over an older playing game with notes', async () => {
    const ff7 = await newGame('FF7', 'playing')
    await repos.logEntries.add({ text: 'Old note', gameId: ff7.id })
    const bg3 = await newGame("Baldur's Gate 3", 'upNext', 1)
    clock.time = NOW
    await repos.games.startPlaying(bg3.id)
    expect(currentGameId(await loadAll())).toBe(bg3.id)
  })

  it('reuses an open playthrough instead of opening a second one', async () => {
    const game = await newGame('Game', 'upNext', 1)
    await repos.playthroughs.create({
      gameId: game.id,
      platform: 'PS5',
      label: '',
      startedAt: T0,
      endedAt: null,
      outcome: null,
    })
    clock.time = NOW
    await repos.games.startPlaying(game.id)
    expect(await repos.playthroughs.list()).toHaveLength(1)
  })

  it('refuses a finished game and writes nothing', async () => {
    const game = await newGame('Game', 'finished')
    await expect(repos.games.startPlaying(game.id)).rejects.toThrow(DataIntegrityError)
    expect((await repos.games.get(game.id))?.stage).toBe('finished')
    expect(await repos.playthroughs.list()).toHaveLength(0)
  })

  it('refuses a missing or deleted game', async () => {
    await expect(repos.games.startPlaying('nope')).rejects.toThrow(RecordNotFoundError)
    const game = await newGame('Game', 'upNext', 1)
    await repos.games.softDelete(game.id)
    await expect(repos.games.startPlaying(game.id)).rejects.toThrow(RecordNotFoundError)
  })
})
