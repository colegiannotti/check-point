// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gamePlaytime } from '../logic'
import { CheckpointDB } from './db'
import { ClockDoubtError, DataIntegrityError, LengthDoubtError } from './errors'
import { createRepos, type Repos } from './repo'

// Saving a checkpoint: "Only when I stop" (P2.19).

/** 2026-12-15 at hh:mm UTC. */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()
const clock = { time: at(21) }
let db: CheckpointDB
let repos: Repos
let gameId: string
let playthroughId: string
let count = 0

beforeEach(async () => {
  clock.time = at(12)
  let n = 0
  db = new CheckpointDB(`checkpoint-checkpoints-test-${++count}`)
  repos = createRepos(db, { now: () => clock.time, newId: () => `id-${++n}` })
  const game = await repos.games.create({
    title: 'Slice & Dice', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: 'onStop', endless: false, platform: null,
  })
  gameId = game.id
  await repos.games.startPlaying(game.id)
  playthroughId = (await repos.playthroughs.list())[0].id
  clock.time = at(21)
})
afterEach(() => db.delete())

const minutes = async () => {
  const [playthroughs, sessions, clockReadings] = await Promise.all([
    repos.playthroughs.list(), repos.sessions.list(), repos.clockReadings.list(),
  ])
  return gamePlaytime(gameId, { playthroughs, sessions, clockReadings }, clock.time).totalMinutes
}
const counts = async () => [
  (await repos.sessions.list()).length, (await repos.clockReadings.list()).length, (await repos.logEntries.list()).length,
]
const note = { text: ' Boss 20 next ', startedAt: at(20, 55) }
const played = (length: number, endedAt = at(21)) => ({ played: { minutes: length, endedAt } })

describe('save', () => {
  it('a length becomes an ended session, with the note on it', async () => {
    await repos.checkpoints.save(playthroughId, { note, ...played(90) })
    const [session] = await repos.sessions.list()
    expect(session).toMatchObject({ playthroughId, startedAt: at(19, 30), endedAt: at(21), endState: 'known', stillPlayingAt: null })
    expect(await repos.logEntries.list()).toMatchObject([
      { gameId, playthroughId, sessionId: session.id, text: 'Boss 20 next', type: 'nextSessionNote', loggedAt: at(20, 55), doneAt: null },
    ])
    expect(await minutes()).toBe(90)
  })

  it('a clock time is saved without making up a session', async () => {
    await repos.checkpoints.save(playthroughId, { note, clock: { minutes: 547, readAt: at(20, 58) } })
    expect(await repos.sessions.list()).toEqual([])
    expect(await repos.clockReadings.list()).toMatchObject([
      { playthroughId, sessionId: null, inGameMinutes: 547, takenAt: at(20, 58), source: 'manual' },
    ])
    expect(await repos.logEntries.list()).toMatchObject([{ playthroughId, sessionId: null }])
    expect(await minutes()).toBe(547)
  })

  it('the next clock time takes over from the lengths', async () => {
    await repos.checkpoints.save(playthroughId, played(90))
    clock.time = at(22)
    await repos.checkpoints.save(playthroughId, { clock: { minutes: 120, readAt: at(22) } })
    expect(await minutes()).toBe(120)
  })

  it('refuses a doubtful clock time or length until confirmed, and writes nothing', async () => {
    await repos.checkpoints.save(playthroughId, played(60))
    await expect(repos.checkpoints.save(playthroughId, { note, ...played(60) })).rejects.toThrow(LengthDoubtError)
    await expect(repos.checkpoints.save(playthroughId, played(13 * 60))).rejects.toThrow(LengthDoubtError)
    expect(await counts()).toEqual([1, 0, 0])
    await repos.checkpoints.save(playthroughId, played(75), { confirmed: true })
    expect(await minutes()).toBe(75)

    await repos.checkpoints.save(playthroughId, { clock: { minutes: 505, readAt: at(21) } })
    const lower = { note, clock: { minutes: 30, readAt: at(21) } }
    await expect(repos.checkpoints.save(playthroughId, lower)).rejects.toThrow(ClockDoubtError)
    expect(await counts()).toEqual([2, 1, 0])
    await repos.checkpoints.save(playthroughId, lower, { confirmed: true })
    expect(await counts()).toEqual([2, 2, 1])
  })

  it('refuses nothing, impossible lengths and the future, confirmed or not', async () => {
    const bad = [{}, played(0), played(-5), played(1.5), played(30, at(21, 1)), played(30, 'x'), { clock: { minutes: 30, readAt: at(22) } }]
    for (const changes of bad) {
      await expect(repos.checkpoints.save(playthroughId, changes, { confirmed: true })).rejects.toThrow(DataIntegrityError)
    }
    expect(await counts()).toEqual([0, 0, 0])
  })
})

describe('undo', () => {
  it('takes back everything that was saved', async () => {
    const length = await repos.checkpoints.save(playthroughId, { note, ...played(90) })
    await repos.checkpoints.undo(length)
    const read = await repos.checkpoints.save(playthroughId, { note, clock: { minutes: 547, readAt: at(21) } })
    await repos.checkpoints.undo(read)
    expect(await counts()).toEqual([0, 0, 0])
    expect(await minutes()).toBe(0)
  })
})
