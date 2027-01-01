// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { currentGameId, gamePlaytime, type LifecycleStage } from '../logic'
import { CheckpointDB } from './db'
import { DataIntegrityError, RecordNotFoundError, SameTitleError } from './errors'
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
    endless: false,
    platform: null,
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

    await repos.games.startPlaying(bg3.id)

    expect(await repos.games.get(bg3.id)).toMatchObject({ stage: 'playing', upNextPosition: null, updatedAt: NOW })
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
      endedOn: null, outcome: null,
    })
    clock.time = NOW
    await repos.games.startPlaying(game.id)
    expect(await repos.playthroughs.list()).toHaveLength(1)
  })

  it('refuses a game already playing and writes nothing', async () => {
    const game = await newGame('Game', 'playing')
    await expect(repos.games.startPlaying(game.id)).rejects.toThrow(DataIntegrityError)
    expect(await repos.playthroughs.list()).toHaveLength(0)
  })

  it('refuses a missing or deleted game', async () => {
    await expect(repos.games.startPlaying('nope')).rejects.toThrow(RecordNotFoundError)
    const game = await newGame('Game', 'upNext', 1)
    await repos.games.softDelete(game.id)
    await expect(repos.games.startPlaying(game.id)).rejects.toThrow(RecordNotFoundError)
  })
})

/** A game being played, pinned, with a session running since T0. */
async function playingGame(extra: { endless?: boolean } = {}) {
  const game = await newGame('Balatro', 'backlog')
  if (extra.endless) await repos.games.update(game.id, { endless: true })
  await repos.games.startPlaying(game.id)
  const [run] = await repos.playthroughs.listBy('gameId', game.id)
  const session = await repos.sessions.start(run.id)
  await repos.settings.update({ pinnedGameId: game.id })
  clock.time = '2026-12-15T12:00:00.000Z'
  return { id: game.id, runId: run.id, sessionId: session.id }
}

/** Everything a move may touch, without the bookkeeping times. */
async function state() {
  const { games, playthroughs, sessions, pinnedGameId } = await loadAll()
  const strip = <T extends { updatedAt: string }>(rows: T[]) => rows.map((row) => ({ ...row, updatedAt: '' }))
  return { games: strip(games), playthroughs: strip(playthroughs), sessions: strip(sessions), pinnedGameId }
}

describe('stage moves', () => {
  it('finish and drop close the playthrough, end the running session and remove the pin', async () => {
    for (const outcome of ['finished', 'dropped'] as const) {
      const { id, runId, sessionId } = await playingGame()
      await (outcome === 'finished' ? repos.games.finish(id) : repos.games.drop(id))
      expect((await repos.games.get(id))?.stage).toBe(outcome)
      expect(await repos.playthroughs.get(runId)).toMatchObject({ endedAt: clock.time, outcome })
      expect(await repos.sessions.get(sessionId)).toMatchObject({ endedAt: clock.time, endState: 'known' })
      expect((await repos.settings.get()).pinnedGameId).toBeNull()
      clock.time = T0
    }
  })

  it('a break ends the session and removes the pin, and playing again goes on with the same playthrough', async () => {
    const { id, runId, sessionId } = await playingGame()
    await repos.games.shelve(id, 'onBreak')
    expect((await repos.games.get(id))?.stage).toBe('onBreak')
    expect(await repos.playthroughs.get(runId)).toMatchObject({ endedAt: null, endedOn: null, outcome: null })
    expect((await repos.sessions.get(sessionId))?.endedAt).toBe(clock.time)
    expect(currentGameId(await loadAll())).toBeNull()

    await repos.games.startPlaying(id)
    expect(await repos.playthroughs.list()).toHaveLength(1)
    expect(currentGameId(await loadAll())).toBe(id)
  })

  it('a forgotten session gets its auto-close end time, not the time of the move', async () => {
    const { id, sessionId } = await playingGame()
    clock.time = '2026-12-17T12:00:00.000Z'
    await repos.games.finish(id)
    expect(await repos.sessions.get(sessionId)).toMatchObject({ endedAt: '2026-12-15T14:10:00.000Z', endState: 'unchecked' })
  })

  it("leaves another game's session and pin alone", async () => {
    const { id: other, sessionId } = await playingGame()
    const game = await newGame('FF7', 'backlog')
    await repos.games.startPlaying(game.id)
    await repos.games.finish(game.id)
    expect((await repos.sessions.get(sessionId))?.endedAt).toBeNull()
    expect((await repos.settings.get()).pinnedGameId).toBe(other)
  })

  it('refuses to finish an endless game and writes nothing', async () => {
    const { id } = await playingGame({ endless: true })
    const before = await state()
    await expect(repos.games.finish(id)).rejects.toThrow(DataIntegrityError)
    expect(await state()).toEqual(before)
    await repos.games.drop(id)
    expect((await repos.games.get(id))?.stage).toBe('dropped')
  })

  it('a dropped game continues its old save or starts over, and refuses to guess', async () => {
    const { id, runId } = await playingGame()
    await repos.games.drop(id)
    await expect(repos.games.startPlaying(id)).rejects.toThrow(/continue/)

    const move = await repos.games.startPlaying(id, 'continue')
    expect(await repos.playthroughs.get(runId)).toMatchObject({ endedAt: null, endedOn: null, outcome: null })
    await repos.games.undoMove(move)
    expect(await repos.playthroughs.get(runId)).toMatchObject({ endedAt: clock.time, outcome: 'dropped' })

    await repos.games.startPlaying(id, 'startOver')
    expect(await repos.playthroughs.list()).toHaveLength(2)
    expect((await repos.playthroughs.get(runId))?.outcome).toBe('dropped')
  })

  it('queues at the end, renumbering games that had no place', async () => {
    const a = await newGame('A', 'upNext')
    const b = await newGame('B', 'backlog')
    const before = await state()
    const move = await repos.games.shelve(b.id, 'upNext')
    expect((await repos.games.get(a.id))?.upNextPosition).toBe(1)
    expect(await repos.games.get(b.id)).toMatchObject({ stage: 'upNext', upNextPosition: 2 })
    await repos.games.undoMove(move)
    expect(await state()).toEqual(before)
  })

  it('reorders the queue', async () => {
    const a = await newGame('A', 'upNext', 1)
    const b = await newGame('B', 'upNext', 2)
    await repos.games.placeInQueue(b.id, 0)
    expect((await repos.games.get(b.id))!.upNextPosition!).toBeLessThan((await repos.games.get(a.id))!.upNextPosition!)
    await repos.games.softDelete(a.id)
    await expect(repos.games.placeInQueue(a.id, 0)).rejects.toThrow(DataIntegrityError)
  })
})

describe('repos.games.moveTo', () => {
  it('goes to any stage the right way, so finishing closes the playthrough and a break does not', async () => {
    const game = await newGame('Balatro', 'backlog')
    await repos.games.moveTo(game.id, 'playing')
    await repos.games.moveTo(game.id, 'onBreak')
    expect(await repos.playthroughs.list()).toMatchObject([{ endedAt: null, endedOn: null, outcome: null }])
    const { to } = await repos.games.moveTo(game.id, 'dropped')
    expect(to).toBe('dropped')
    expect(await repos.playthroughs.list()).toMatchObject([{ outcome: 'dropped' }])

    await expect(repos.games.moveTo(game.id, 'playing')).rejects.toThrow('continue the old save')
    await repos.games.moveTo(game.id, 'playing', 'continue')
    await repos.games.moveTo(game.id, 'finished')
    expect(await repos.playthroughs.list()).toMatchObject([{ outcome: 'finished' }])
  })
})

describe('repos.games.undoMove', () => {
  it('puts everything back after each way of stopping', async () => {
    const { id } = await playingGame()
    const before = await state()
    const moves = [
      () => repos.games.finish(id),
      () => repos.games.drop(id),
      () => repos.games.shelve(id, 'onBreak'),
      () => repos.games.shelve(id, 'upNext'),
      () => repos.games.shelve(id, 'backlog'),
    ]
    for (const move of moves) {
      await repos.games.undoMove(await move())
      expect(await state()).toEqual(before)
    }
  })

  it('takes a new playthrough away again, unless I logged something on it', async () => {
    const game = await newGame('Game', 'upNext', 3)
    await repos.games.undoMove(await repos.games.startPlaying(game.id))
    expect(await repos.games.get(game.id)).toMatchObject({ stage: 'upNext', upNextPosition: 3 })
    expect(await repos.playthroughs.list()).toHaveLength(0)

    const move = await repos.games.startPlaying(game.id)
    await repos.logEntries.add({ text: 'First note', gameId: game.id })
    await expect(repos.games.undoMove(move)).rejects.toThrow(DataIntegrityError)
    expect((await repos.games.get(game.id))?.stage).toBe('playing')
    expect(await repos.logEntries.list()).toHaveLength(1)
  })

  it('refuses once the game has moved on', async () => {
    const { id } = await playingGame()
    const move = await repos.games.finish(id)
    await repos.games.shelve(id, 'backlog')
    await expect(repos.games.undoMove(move)).rejects.toThrow(DataIntegrityError)
    expect((await repos.games.get(id))?.stage).toBe('backlog')
  })

  it('keeps a newer session running and a newer pin', async () => {
    const { id, sessionId } = await playingGame()
    const move = await repos.games.shelve(id, 'onBreak')
    const other = await newGame('FF7', 'backlog')
    await repos.games.startPlaying(other.id)
    const [run] = await repos.playthroughs.listBy('gameId', other.id)
    const newer = await repos.sessions.start(run.id)
    await repos.settings.update({ pinnedGameId: other.id })

    await repos.games.undoMove(move)
    expect((await repos.games.get(id))?.stage).toBe('playing')
    expect((await repos.sessions.get(sessionId))?.endedAt).not.toBeNull()
    expect((await repos.sessions.get(newer.id))?.endedAt).toBeNull()
    expect((await repos.settings.get()).pinnedGameId).toBe(other.id)
  })
})

describe('repos.games.add', () => {
  const tunic = { title: 'Tunic', platform: null, stage: 'backlog', releaseDate: null, endless: false } as const

  it('saves a game with only a title', async () => {
    const { gameId } = await repos.games.add(tunic)
    expect(await repos.games.get(gameId)).toMatchObject({ ...tunic, upNextPosition: null, coverArtUrl: null, loggingStyle: null, tier: null })
    expect(await repos.playthroughs.list()).toEqual([])
  })

  it('saves every field, trimmed', async () => {
    const full = { title: ' Silksong ', platform: 'PS5', stage: 'watchlist', releaseDate: '2027-09', endless: true } as const
    const { gameId } = await repos.games.add(full)
    expect(await repos.games.get(gameId)).toMatchObject({ ...full, title: 'Silksong' })
  })

  it('up next: joins the end of the queue', async () => {
    await newGame('First', 'upNext', 1)
    const { gameId } = await repos.games.add({ ...tunic, stage: 'upNext' })
    expect((await repos.games.get(gameId))?.upNextPosition).toBe(2)
  })

  it('playing: opens a playthrough on its platform, which makes it current', async () => {
    const { gameId } = await repos.games.add({ ...tunic, platform: 'PS5', stage: 'playing' })
    expect(await repos.playthroughs.list()).toMatchObject([{ gameId, platform: 'PS5', startedAt: T0, endedAt: null }])
    expect(currentGameId(await loadAll())).toBe(gameId)
  })

  it('a title I already have needs a yes, and writes nothing without it', async () => {
    await repos.games.add(tunic)
    await expect(repos.games.add({ ...tunic, title: 'TUNIC' })).rejects.toThrow(SameTitleError)
    await expect(repos.games.add({ ...tunic, title: 'TUNIC' })).rejects.toThrow(/already in your library/)
    expect(await repos.games.list()).toHaveLength(1)
    await repos.games.add({ ...tunic, title: 'TUNIC' }, { confirmed: true })
    expect(await repos.games.list()).toHaveLength(2)
  })

  it('refuses an empty title and a date that does not exist, also on an edit', async () => {
    await expect(repos.games.add({ ...tunic, title: '  ' })).rejects.toThrow(/title/)
    await expect(repos.games.add({ ...tunic, releaseDate: '2027-02-30' })).rejects.toThrow(/2027-02-30/)
    expect(await repos.games.list()).toEqual([])
    const { gameId } = await repos.games.add(tunic)
    await expect(repos.games.update(gameId, { title: '' })).rejects.toThrow(DataIntegrityError)
    await expect(repos.games.update(gameId, { releaseDate: '2027-13' })).rejects.toThrow(DataIntegrityError)
  })

  it('undoAdd removes the game with the playthrough it opened', async () => {
    const { gameId } = await repos.games.add({ ...tunic, stage: 'playing' })
    await repos.games.undoAdd(gameId)
    expect(await repos.games.list()).toEqual([])
    expect(await repos.playthroughs.list()).toEqual([])
  })

  it('undoAdd refuses once something is logged on the game', async () => {
    const { gameId } = await repos.games.add(tunic)
    await repos.logEntries.create({ gameId, playthroughId: null, sessionId: null, loggedAt: T0, text: 'Looks great', type: null, doneAt: null })
    await expect(repos.games.undoAdd(gameId)).rejects.toThrow(/logged/)
    expect(await repos.games.list()).toHaveLength(1)

    const playing = await repos.games.add({ ...tunic, title: 'Hades', stage: 'playing' })
    const run = (await repos.playthroughs.listBy('gameId', playing.gameId))[0]
    await repos.sessions.start(run.id)
    await expect(repos.games.undoAdd(playing.gameId)).rejects.toThrow(/logged/)
  })
})

describe('a game I already played', () => {
  const nothing = { endedOn: null, minutes: null, tier: null, reviewText: '' }
  const ico = { title: 'Ico', platform: null, stage: 'finished', releaseDate: null, endless: false, past: nothing } as const
  const full = { ...ico, platform: 'PS2', stage: 'dropped', past: { endedOn: '2009-08', minutes: 540, tier: 'A', reviewText: 'Lovely.' } } as const
  const onlyRun = async (gameId: string) => (await repos.playthroughs.listBy('gameId', gameId))[0]
  const minutes = async (gameId: string) => gamePlaytime(gameId, await loadAll(), clock.time).totalMinutes

  it('saves with only a title and how it ended: one run that is over, and nothing made up', async () => {
    const { gameId, readingId } = await repos.games.add(ico)
    expect(await repos.games.get(gameId)).toMatchObject({ title: 'Ico', stage: 'finished', tier: null, reviewText: '' })
    expect(await repos.playthroughs.list()).toMatchObject([{ gameId, platform: null, startedAt: null, endedAt: null, endedOn: null, outcome: 'finished' }])
    expect(readingId).toBeNull()
    expect(await repos.clockReadings.list()).toEqual([])
  })

  it('saves every field, and the hours are its playtime', async () => {
    const { gameId } = await repos.games.add(full)
    expect(await repos.games.get(gameId)).toMatchObject({ stage: 'dropped', tier: 'A', reviewText: 'Lovely.' })
    expect(await onlyRun(gameId)).toMatchObject({ platform: 'PS2', endedOn: '2009-08', outcome: 'dropped' })
    expect(await minutes(gameId)).toBe(540)
    expect(await repos.sessions.list()).toEqual([])
  })

  it('refuses a finished endless game and an end that is still to come, and writes nothing', async () => {
    await expect(repos.games.add({ ...ico, endless: true })).rejects.toThrow(/endless/)
    await expect(repos.games.add({ ...ico, past: { ...nothing, endedOn: '2027' } })).rejects.toThrow(/still to come/)
    expect(await repos.games.list()).toEqual([])
  })

  it('undoAdd takes it away with its hours, but not with anything logged since', async () => {
    const first = await repos.games.add(full)
    await repos.games.undoAdd(first.gameId, first)
    expect(await repos.games.list()).toEqual([])
    expect(await repos.clockReadings.list()).toEqual([])
    const second = await repos.games.add(full)
    await repos.logEntries.create({ gameId: second.gameId, playthroughId: null, sessionId: null, loggedAt: T0, text: 'x', type: null, doneAt: null })
    await expect(repos.games.undoAdd(second.gameId, second)).rejects.toThrow(/logged/)
  })

  it('can be picked up again, and Undo gives back its rough end', async () => {
    const { gameId } = await repos.games.add(full)
    const move = await repos.games.startPlaying(gameId, 'continue')
    expect(await onlyRun(gameId)).toMatchObject({ endedOn: null, outcome: null })
    await repos.games.undoMove(move)
    expect(await onlyRun(gameId)).toMatchObject({ endedOn: '2009-08', outcome: 'dropped' })
  })

  it('an end without an outcome is refused', async () => {
    const { gameId } = await repos.games.add(full)
    const { id } = await onlyRun(gameId)
    await expect(repos.playthroughs.update(id, { outcome: null })).rejects.toThrow(/outcome/)
  })

  it('edit changes how it ended, its hours, tier and review', async () => {
    const { gameId } = await repos.games.add(full)
    clock.time = NOW
    await repos.games.edit(gameId, { platform: 'PS3', past: { outcome: 'finished', endedOn: '2011', minutes: 600, tier: null, reviewText: 'Still lovely.' } })
    expect(await repos.games.get(gameId)).toMatchObject({ stage: 'finished', tier: null, reviewText: 'Still lovely.' })
    expect(await onlyRun(gameId)).toMatchObject({ platform: 'PS3', endedAt: null, endedOn: '2011', outcome: 'finished' })
    expect(await minutes(gameId)).toBe(600)
    expect(await repos.clockReadings.list()).toHaveLength(1)
    await repos.games.edit(gameId, { past: { minutes: null } })
    expect(await minutes(gameId)).toBe(0)
  })

  it('edit gives a game from my tracker a rougher end instead of its exact one', async () => {
    const game = await newGame('Lies of P', 'finished')
    clock.time = NOW
    await repos.playthroughs.create({
      gameId: game.id, platform: 'PS5', label: '', startedAt: '2024-09-07T16:00:00.000Z', endedAt: '2024-10-22T16:00:00.000Z', endedOn: null, outcome: 'finished',
    })
    await repos.games.edit(game.id, { past: { tier: 'S' } })
    expect(await onlyRun(game.id)).toMatchObject({ endedAt: '2024-10-22T16:00:00.000Z', endedOn: null })
    await expect(repos.games.edit(game.id, { past: { endedOn: '2023' } })).rejects.toThrow(/before you started/)
    await repos.games.edit(game.id, { past: { endedOn: '2024-11' } })
    expect(await onlyRun(game.id)).toMatchObject({ endedAt: null, endedOn: '2024-11' })
  })
})

describe('repos.games.edit', () => {
  const tunic = { title: 'Tunic', platform: 'PC', stage: 'backlog', releaseDate: null, endless: false } as const

  it('changes title, platform, release date and endless, and deleting can be undone', async () => {
    const { gameId } = await repos.games.add(tunic)
    await repos.games.edit(gameId, { title: ' Tunic 2 ', platform: 'PS5', releaseDate: '2028', endless: true })
    expect(await repos.games.get(gameId)).toMatchObject({ title: 'Tunic 2', platform: 'PS5', releaseDate: '2028', endless: true })
    await repos.games.softDelete(gameId)
    await repos.games.restore(gameId)
    expect(await repos.games.get(gameId)).toMatchObject({ title: 'Tunic 2' })
  })

  it('asks about a title another game has, but not about its own', async () => {
    const { gameId } = await repos.games.add(tunic)
    await repos.games.add({ ...tunic, title: 'Hades' })
    await repos.games.edit(gameId, { title: 'TUNIC' })
    await expect(repos.games.edit(gameId, { title: 'hades' })).rejects.toThrow(SameTitleError)
    await repos.games.edit(gameId, { title: 'hades' }, { confirmed: true })
    expect((await repos.games.get(gameId))?.title).toBe('hades')
  })

  it('on a started game the platform is the one I play on, and a separate plan stays', async () => {
    const { gameId } = await repos.games.add({ ...tunic, stage: 'playing' })
    await repos.games.edit(gameId, { platform: 'PS5' })
    expect((await repos.games.get(gameId))?.platform).toBe('PS5') // it was the same one
    expect((await repos.playthroughs.list())[0].platform).toBe('PS5')
    await repos.games.update(gameId, { platform: 'Switch' })
    await repos.games.edit(gameId, { platform: 'PC' })
    expect((await repos.games.get(gameId))?.platform).toBe('Switch')
    expect((await repos.playthroughs.list())[0].platform).toBe('PC')
  })

  it('refuses to change the end of a game I ended here, and writes nothing', async () => {
    const { gameId } = await repos.games.add({ ...tunic, stage: 'playing' })
    clock.time = NOW
    await repos.games.finish(gameId)
    await expect(repos.games.edit(gameId, { title: 'X', past: { endedOn: '2019' } })).rejects.toThrow(DataIntegrityError)
    expect((await repos.games.get(gameId))?.title).toBe('Tunic')
  })
})
