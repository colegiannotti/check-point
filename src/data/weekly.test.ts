// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CheckpointDB } from './db'
import { ClockDoubtError, DataIntegrityError } from './errors'
import { createRepos, type Repos } from './repo'

// Saving a weekly check-in (P2.22).

/** 2027-01-<day> at 20:00 UTC. */
const on = (day: number) => new Date(Date.UTC(2027, 0, day, 20)).toISOString()
const clock = { time: on(1) }
let db: CheckpointDB
let repos: Repos
let runs: string[]
let count = 0

beforeEach(async () => {
  clock.time = on(1)
  let n = 0
  db = new CheckpointDB(`checkpoint-weekly-test-${++count}`)
  repos = createRepos(db, { now: () => clock.time, newId: () => `id-${++n}` })
  runs = []
  for (const title of ['FF7', 'Balatro']) {
    const game = await repos.games.create({
      title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false, completionGoal: 'none',
      trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
    })
    await repos.games.startPlaying(game.id)
    runs.push((await repos.playthroughs.listBy('gameId', game.id))[0].id)
  }
})
afterEach(() => db.delete())

const checkIn = (day: number, first: number, second: number) => ({
  readAt: on(day), clocks: [{ playthroughId: runs[0], minutes: first }, { playthroughId: runs[1], minutes: second }],
})
const readings = async () => (await repos.clockReadings.list()).map((r) => r.inGameMinutes).sort((a, b) => a - b)
const checkedAt = async () => (await repos.settings.get()).weeklyCheckedAt

describe('weekly.save', () => {
  it('saves a clock time per game, without sessions, and when I checked in', async () => {
    clock.time = on(3)
    await repos.weekly.save(checkIn(3, 505, 1862))
    expect(await repos.clockReadings.listBy('playthroughId', runs[0])).toMatchObject([
      { sessionId: null, inGameMinutes: 505, takenAt: on(3), source: 'weekly' },
    ])
    expect(await readings()).toEqual([505, 1862])
    expect(await repos.sessions.list()).toEqual([])
    expect(await checkedAt()).toBe(on(3))
  })

  it('a week without playing saves only that I checked in', async () => {
    clock.time = on(3)
    await repos.weekly.save({ readAt: on(3), clocks: [] })
    expect([await readings(), await checkedAt()]).toEqual([[], on(3)])
  })

  it('one doubtful clock time refuses the whole check-in, until confirmed', async () => {
    clock.time = on(3)
    await repos.weekly.save(checkIn(3, 505, 1862))
    clock.time = on(10)
    await expect(repos.weekly.save(checkIn(10, 635, 30))).rejects.toThrow(ClockDoubtError)
    expect([await readings(), await checkedAt()]).toEqual([[505, 1862], on(3)])
    await repos.weekly.save(checkIn(10, 635, 30), { confirmed: true })
    expect(await readings()).toEqual([30, 505, 635, 1862])
  })

  it('a new save also gets 0:00 at the moment I started playing, so the whole clock counts', async () => {
    clock.time = on(3)
    const saved = await repos.weekly.save({ readAt: on(3), clocks: [{ playthroughId: runs[0], minutes: 300, newSave: true }] })
    expect(await repos.clockReadings.listBy('playthroughId', runs[0])).toMatchObject([
      { inGameMinutes: 0, takenAt: on(1), source: 'weekly' },
      { inGameMinutes: 300, takenAt: on(3), source: 'weekly' },
    ])
    await repos.weekly.undo(saved)
    expect(await readings()).toEqual([])
  })

  it('refuses a new save on a run that has a clock time', async () => {
    clock.time = on(3)
    await repos.weekly.save(checkIn(3, 505, 1862))
    const again = { readAt: on(3), clocks: [{ playthroughId: runs[0], minutes: 600, newSave: true }] }
    await expect(repos.weekly.save(again, { confirmed: true })).rejects.toThrow(DataIntegrityError)
    expect(await readings()).toEqual([505, 1862])
  })

  it('refuses a time that is not up to now', async () => {
    for (const readAt of [on(2), 'x']) {
      await expect(repos.weekly.save({ readAt, clocks: [] })).rejects.toThrow(DataIntegrityError)
    }
  })
})

describe('weekly.undo', () => {
  it('takes back the clock times, and the check-in is due again as before', async () => {
    clock.time = on(3)
    await repos.weekly.save(checkIn(3, 505, 1862))
    clock.time = on(10)
    const saved = await repos.weekly.save(checkIn(10, 635, 1902))
    await repos.weekly.undo(saved)
    expect([await readings(), await checkedAt()]).toEqual([[505, 1862], on(3)])
  })
})
