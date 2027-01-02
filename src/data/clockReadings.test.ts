// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CheckpointDB } from './db'
import { ClockDoubtError, DataIntegrityError, RecordNotFoundError } from './errors'
import { createRepos, type Repos } from './repo'

// The one way in for clock times (P2.20): whatever saves one, a doubtful time
// needs clockConfirmed.

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()
const clock = { time: at(19) }
let db: CheckpointDB
let repos: Repos
let playthroughId: string
let count = 0

/** FF7, whose clock said 8:25 at 12:00. It's 19:00 now. */
beforeEach(async () => {
  clock.time = at(19)
  let n = 0
  db = new CheckpointDB(`checkpoint-clock-test-${++count}`)
  repos = createRepos(db, { now: () => clock.time, newId: () => `id-${++n}` })
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
  await repos.games.startPlaying(game.id)
  playthroughId = (await repos.playthroughs.list())[0].id
  await repos.clockReadings.record({ playthroughId, sessionId: null, inGameMinutes: 505, takenAt: at(12), source: 'manual' })
})
afterEach(() => db.delete())

const saved = async () => (await repos.clockReadings.list()).map((r) => r.inGameMinutes).sort((a, b) => a - b)
const manual = (inGameMinutes: number, takenAt = at(19)) => ({ playthroughId, sessionId: null, inGameMinutes, takenAt, source: 'manual' as const })

describe('record', () => {
  it('saves a clock time that fits', async () => {
    expect(await repos.clockReadings.record(manual(600))).toMatchObject({ inGameMinutes: 600, takenAt: at(19) })
    expect(await saved()).toEqual([505, 600])
  })

  it('refuses a lower one and one that gained too much, until confirmed', async () => {
    for (const minutes of [30, 5331]) {
      await expect(repos.clockReadings.record(manual(minutes))).rejects.toThrow(ClockDoubtError)
    }
    expect(await saved()).toEqual([505])
    await repos.clockReadings.record(manual(30), { clockConfirmed: true })
    expect(await saved()).toEqual([30, 505])
  })

  it('refuses what is not a clock time, confirmed or not', async () => {
    for (const minutes of [-1, 1.5, NaN]) {
      await expect(repos.clockReadings.record(manual(minutes), { clockConfirmed: true })).rejects.toThrow(DataIntegrityError)
    }
  })

  it('goes by when the clock was read, not the time it is saved at', async () => {
    // 6h after 8:25 can't be right at 13:00, but it can at 19:00.
    await expect(repos.clockReadings.record(manual(865, at(13)))).rejects.toThrow(ClockDoubtError)
    await repos.clockReadings.record(manual(865, at(13)), { readAt: at(19) })
    expect(await saved()).toEqual([505, 865])
  })

  it('is the only way in: there is no create or update', () => {
    expect(Object.keys(repos.clockReadings)).toContain('record')
    expect(Object.keys(repos.clockReadings)).not.toContain('create')
    expect(Object.keys(repos.clockReadings)).not.toContain('update')
  })
})

describe('a clock time from before now', () => {
  it('is compared with the one after it too', async () => {
    await expect(repos.clockReadings.record(manual(506, at(11)))).rejects.toThrow(ClockDoubtError)
    await repos.clockReadings.record(manual(450, at(11)))
    expect(await saved()).toEqual([450, 505])
  })

  it('can’t be later than now', async () => {
    await expect(repos.clockReadings.record(manual(600, at(20)), { clockConfirmed: true })).rejects.toThrow(DataIntegrityError)
    await expect(repos.clockReadings.record(manual(600, 'soon'), { clockConfirmed: true })).rejects.toThrow(DataIntegrityError)
  })
})

describe('edit', () => {
  const first = async () => (await repos.clockReadings.list())[0].id

  it('changes only what is given', async () => {
    const id = await first()
    expect(await repos.clockReadings.edit(id, { inGameMinutes: 480 })).toMatchObject({ inGameMinutes: 480, takenAt: at(12), source: 'manual' })
    expect(await repos.clockReadings.edit(id, { takenAt: at(13) })).toMatchObject({ inGameMinutes: 480, takenAt: at(13) })
  })

  it('asks when it looks wrong next to the one before or after, not next to itself', async () => {
    await repos.clockReadings.record(manual(600, at(15)))
    await repos.clockReadings.record(manual(700, at(18)))
    const middle = (await repos.clockReadings.list()).find((r) => r.inGameMinutes === 600)!.id
    for (const inGameMinutes of [504, 701]) {
      await expect(repos.clockReadings.edit(middle, { inGameMinutes })).rejects.toThrow(ClockDoubtError)
    }
    await expect(repos.clockReadings.edit(middle, { takenAt: at(18, 30) })).rejects.toThrow(ClockDoubtError)
    expect(await saved()).toEqual([505, 600, 700])
    await repos.clockReadings.edit(middle, { inGameMinutes: 620 })
    await repos.clockReadings.edit(middle, { inGameMinutes: 30 }, { clockConfirmed: true })
    expect(await saved()).toEqual([30, 505, 700])
  })

  it('refuses what can never be right, confirmed or not', async () => {
    const id = await first()
    for (const changes of [{ inGameMinutes: 1.5 }, { takenAt: at(20) }, { takenAt: 'soon' }]) {
      await expect(repos.clockReadings.edit(id, changes, { clockConfirmed: true })).rejects.toThrow(DataIntegrityError)
    }
    await expect(repos.clockReadings.edit('nope', { inGameMinutes: 1 })).rejects.toThrow(RecordNotFoundError)
  })

  it('keeps the date of one that belongs to a session or a weekly check-in', async () => {
    const session = await repos.sessions.start(playthroughId, { clockMinutes: 510 })
    const [ofSession] = await repos.clockReadings.listBy('sessionId', session.id)
    const weekly = await repos.clockReadings.record({ ...manual(510), source: 'weekly' })
    for (const { id } of [ofSession, weekly]) {
      await expect(repos.clockReadings.edit(id, { takenAt: at(14) }, { clockConfirmed: true })).rejects.toThrow(DataIntegrityError)
      await repos.clockReadings.edit(id, { inGameMinutes: 511 }, { clockConfirmed: true })
    }
    // Without its session it's a clock time like any other.
    await repos.sessions.softDelete(session.id)
    expect(await repos.clockReadings.edit(ofSession.id, { takenAt: at(14) }, { clockConfirmed: true })).toMatchObject({ takenAt: at(14) })
  })
})

describe('every session call that saves a clock time', () => {
  /** Each returns the call to try, on a session in the state it needs. */
  const calls: Record<string, () => Promise<(options: { clockMinutes: number; clockConfirmed?: boolean }) => Promise<unknown>>> = {
    start: async () => (o) => repos.sessions.start(playthroughId, o),
    end: async () => {
      const { id } = await repos.sessions.start(playthroughId)
      return (o) => repos.sessions.end(id, o)
    },
    addStartClock: async () => {
      const { id } = await repos.sessions.start(playthroughId)
      return ({ clockMinutes, ...rest }) => repos.sessions.addStartClock(id, clockMinutes, rest)
    },
    finish: async () => {
      const { id } = await repos.sessions.start(playthroughId)
      await repos.sessions.end(id)
      return (o) => repos.sessions.finish(id, o)
    },
    reviewAutoClose: async () => {
      const { id } = await repos.sessions.start(playthroughId)
      await repos.sessions.end(id, { unchecked: true })
      return (o) => repos.sessions.reviewAutoClose(id, o)
    },
    markUntimed: async () => {
      const { id } = await repos.sessions.start(playthroughId)
      await repos.sessions.end(id, { unchecked: true })
      return (o) => repos.sessions.markUntimed(id, o)
    },
  }

  for (const [name, prepare] of Object.entries(calls)) {
    it(`${name} saves nothing for 0:30 after 8:25, until confirmed`, async () => {
      const call = await prepare()
      const before = await repos.sessions.list()
      await expect(call({ clockMinutes: 30 })).rejects.toThrow(ClockDoubtError)
      expect(await saved()).toEqual([505])
      expect(await repos.sessions.list()).toEqual(before)
      await call({ clockMinutes: 30, clockConfirmed: true })
      expect(await saved()).toEqual([30, 505])
    })
  }

  it('a forgotten session is judged by the time now, not by its guessed end', async () => {
    const { id } = await repos.sessions.start(playthroughId)
    clock.time = at(40) // 21 h later; it closes at 23:10
    await repos.sessions.autoCloseOverdue()
    // 20 h on the clock since 12:00: too much by 23:10, fine by now.
    await repos.sessions.markUntimed(id, { clockMinutes: 505 + 20 * 60 })
    expect(await saved()).toEqual([505, 1705])
  })
})
