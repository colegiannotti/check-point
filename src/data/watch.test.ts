// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CheckpointDB } from './db'
import { createRepos, type NewRecord, type Repos } from './repo'
import { watch } from './watch'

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
  db = new CheckpointDB(`checkpoint-watch-test-${++dbCount}`)
  repos = createRepos(db)
})

afterEach(async () => {
  await db.delete()
})

/** Resolves when `values` has at least n entries (polls; liveQuery is async). */
async function waitForCount(values: unknown[], n: number) {
  for (let i = 0; i < 200 && values.length < n; i++) await new Promise((r) => setTimeout(r, 5))
  expect(values.length).toBeGreaterThanOrEqual(n)
}

describe('watch', () => {
  it('sends the first result, then a new one after a record is added', async () => {
    const counts: number[] = []
    const stop = watch(() => repos.games.list()).subscribe((games) => counts.push(games.length))
    await waitForCount(counts, 1)
    expect(counts[0]).toBe(0)

    await repos.games.create(gameInput)
    await waitForCount(counts, 2)
    expect(counts.at(-1)).toBe(1)
    stop()
  })

  it('sends nothing more after unsubscribing', async () => {
    const counts: number[] = []
    const stop = watch(() => repos.games.list()).subscribe((games) => counts.push(games.length))
    await waitForCount(counts, 1)
    stop()

    await repos.games.create(gameInput)
    await new Promise((r) => setTimeout(r, 100))
    expect(counts).toEqual([0])
  })

  it('reports a failing query to onError', async () => {
    const errors: unknown[] = []
    const stop = watch(() => Promise.reject(new Error('boom'))).subscribe(
      () => {},
      (error) => errors.push(error),
    )
    await waitForCount(errors, 1)
    expect((errors[0] as Error).message).toBe('boom')
    stop()
  })
})
