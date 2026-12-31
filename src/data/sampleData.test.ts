// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  currentGameId,
  exportToJson,
  gamePlaytime,
  homeEmptyState,
  nextPromptAt,
  parseImport,
  planAutoClose,
  playthroughPlaytime,
} from '../logic'
import { CheckpointDB } from './db'
import { exportAll } from './exportData'
import { createRepos, type Repos } from './repo'
import { isDatabaseEmpty, resetSampleData, SAMPLE_CURRENT_GAME_TITLE, seedSampleData } from './sampleData'

const NOW = '2026-12-16T15:00:00.000Z'

let dbCount = 0
let db: CheckpointDB
let repos: Repos

beforeEach(() => {
  db = new CheckpointDB(`checkpoint-sample-test-${++dbCount}`)
  repos = createRepos(db, { now: () => NOW })
})

afterEach(async () => {
  await db.delete()
})

/** Everything the current-game rule and playtime need, read through the repos. */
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

describe('seedSampleData', () => {
  it('seeds an empty DB, and currentGameId returns FF7', async () => {
    expect(await seedSampleData(db, { now: NOW })).toBe(true)
    const all = await loadAll()
    const ff7 = all.games.find((g) => g.title === SAMPLE_CURRENT_GAME_TITLE)
    expect(ff7).toBeDefined()
    expect(currentGameId(all)).toBe(ff7!.id)
  })

  it('covers the SPEC sample set', async () => {
    await seedSampleData(db, { now: NOW })
    const all = await loadAll()
    const stageOf = (title: string) => all.games.find((g) => g.title === title)?.stage
    expect(stageOf('Final Fantasy VII')).toBe('playing')
    expect(stageOf('Nine Sols')).toBe('finished')
    expect(stageOf("Baldur's Gate 3")).toBe('upNext')
    expect(stageOf('Slice & Dice')).toBe('backlog')
    expect(stageOf('Factorio')).toBe('dropped')

    const ff7 = all.games.find((g) => g.title === 'Final Fantasy VII')!
    const ff7Runs = all.playthroughs.filter((p) => p.gameId === ff7.id)
    expect(ff7Runs).toHaveLength(1)
    expect(ff7Runs[0].endedAt).toBeNull() // open playthrough

    const nineSols = all.games.find((g) => g.title === 'Nine Sols')!
    const nineRuns = all.playthroughs.filter((p) => p.gameId === nineSols.id)
    expect(nineRuns.map((p) => p.outcome)).toEqual(['finished'])

    expect(all.sessions.length).toBeGreaterThan(0)
    expect(all.sessions.every((s) => s.endedAt !== null)).toBe(true) // nothing left running
    expect(all.clockReadings.some((r) => r.sessionId === null)).toBe(true)
    expect(all.entries.some((e) => e.sessionId === null)).toBe(true)
    expect(all.entries.some((e) => e.type === 'nextSessionNote')).toBe(true)

    const categories = await repos.rubricCategories.list()
    expect(categories.length).toBeGreaterThanOrEqual(3)
    expect(categories.length).toBeLessThanOrEqual(4)
    const scores = await repos.rubricScores.list()
    expect(scores.length).toBeGreaterThan(0)
    expect(scores.every((s) => s.gameId === nineSols.id)).toBe(true)
  })

  it('FF7 numbers add up: playtime = latest clock reading, no time after it', async () => {
    await seedSampleData(db, { now: NOW })
    const all = await loadAll()
    const ff7 = all.games.find((g) => g.title === 'Final Fantasy VII')!
    const input = { playthroughs: all.playthroughs, sessions: all.sessions, clockReadings: all.clockReadings }
    const run = all.playthroughs.find((p) => p.gameId === ff7.id)!
    const pt = playthroughPlaytime(run.id, input, NOW)
    expect(pt.totalMinutes).toBe(505)
    expect(pt.sessionCount).toBe(3)
    expect(gamePlaytime(ff7.id, input, NOW).totalMinutes).toBe(505)
  })

  it('times count back from now: nothing is in the future, FF7 played within the last day', async () => {
    await seedSampleData(db, { now: NOW })
    const all = await loadAll()
    const times = [
      ...all.sessions.flatMap((s) => [s.startedAt, s.endedAt!]),
      ...all.entries.map((e) => e.loggedAt),
      ...all.clockReadings.map((r) => r.takenAt),
    ]
    expect(times.every((t) => t <= NOW)).toBe(true)
    const latestEnd = all.sessions.map((s) => s.endedAt!).sort().at(-1)!
    expect(Date.parse(NOW) - Date.parse(latestEnd)).toBeLessThan(24 * 60 * 60_000)
  })

  it('passes the import validator (obeys every data rule)', async () => {
    await seedSampleData(db, { now: NOW })
    const text = exportToJson(await exportAll(db, { exportedAt: NOW, appVersion: '0.0.0' }))
    expect(() => parseImport(text)).not.toThrow()
  })

  it('does nothing the second time', async () => {
    await seedSampleData(db, { now: NOW })
    const before = await exportAll(db, { exportedAt: NOW, appVersion: '0.0.0' })
    expect(await seedSampleData(db, { now: NOW })).toBe(false)
    expect(await exportAll(db, { exportedAt: NOW, appVersion: '0.0.0' })).toEqual(before)
  })

  it('does nothing when the DB holds only a soft-deleted record', async () => {
    const game = await repos.games.create({
      title: 'Mine',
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
    await repos.games.softDelete(game.id)
    expect(await seedSampleData(db, { now: NOW })).toBe(false)
    expect(await db.table('games').count()).toBe(1)
  })

  it('does nothing when the DB holds only settings', async () => {
    await repos.settings.update({ sessionMaxMinutes: 120 })
    expect(await seedSampleData(db, { now: NOW })).toBe(false)
    expect(await db.table('games').count()).toBe(0)
  })

  it('refuses a now that is not a time, writing nothing', async () => {
    await expect(seedSampleData(db, { now: 'yesterday' })).rejects.toThrow('not a time')
    expect(await isDatabaseEmpty(db)).toBe(true)
  })
})

describe('resetSampleData', () => {
  it('"full" replaces whatever is there with the normal sample set', async () => {
    await repos.games.create({
      title: 'Real game',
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
    await resetSampleData(db, { now: NOW, variant: 'full' })
    const all = await loadAll()
    expect(all.games.map((g) => g.title)).not.toContain('Real game')
    expect(all.games.find((g) => g.id === currentGameId(all))?.title).toBe(SAMPLE_CURRENT_GAME_TITLE)
  })

  it('"noCurrentGame": nothing is current and Home offers the up-next game', async () => {
    await resetSampleData(db, { now: NOW, variant: 'noCurrentGame' })
    const all = await loadAll()
    expect(currentGameId(all)).toBeNull()
    expect(homeEmptyState(all.games)).toMatchObject({ kind: 'upNext', title: "Baldur's Gate 3" })
  })

  it('"nothingQueued": nothing is current and the queue is empty', async () => {
    await resetSampleData(db, { now: NOW, variant: 'nothingQueued' })
    const all = await loadAll()
    expect(currentGameId(all)).toBeNull()
    expect(homeEmptyState(all.games)).toEqual({ kind: 'addGame' })
  })

  it('keeps the rest of the sample set in the empty variants', async () => {
    await resetSampleData(db, { now: NOW, variant: 'nothingQueued' })
    const titles = (await repos.games.list()).map((g) => g.title)
    expect(titles).toEqual(expect.arrayContaining(['Nine Sols', 'Factorio', 'Slice & Dice']))
  })

  it('"sessionAtMax": the current game has a session whose "still playing?" prompt is due', async () => {
    await resetSampleData(db, { now: NOW, variant: 'sessionAtMax' })
    const [open] = (await repos.sessions.list()).filter((s) => s.endedAt === null)
    expect(nextPromptAt(open, 240)).toBe(NOW)
    const all = await loadAll()
    expect(all.playthroughs.find((p) => p.id === open.playthroughId)?.gameId).toBe(currentGameId(all))
  })

  it('"forgottenSession": an open session is past its auto-close time', async () => {
    await resetSampleData(db, { now: NOW, variant: 'forgottenSession' })
    expect(planAutoClose(await repos.sessions.list(), NOW, 240)).toHaveLength(1)
  })
})
