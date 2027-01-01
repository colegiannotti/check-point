// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CheckpointDB } from './db'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import { createRepos, type Repos } from './repo'

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()

// A clock the test sets by hand: `clock.time = at(21)` moves "now".
const clock = { time: at(19) }

function fakeIds() {
  let n = 0
  return () => `id-${String(++n).padStart(3, '0')}`
}

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(() => {
  clock.time = at(19)
  db = new CheckpointDB(`checkpoint-entries-test-${++dbCount}`)
  repos = createRepos(db, { now: () => clock.time, newId: fakeIds() })
})

afterEach(async () => {
  await db.delete()
})

async function seedGame(title: string, stage: 'playing' | 'watchlist' = 'playing', withPlaythrough = true) {
  const game = await repos.games.create({
    title,
    coverArtUrl: null,
    stage,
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
  const playthrough = withPlaythrough
    ? await repos.playthroughs.create({
        gameId: game.id,
        platform: null,
        label: '',
        startedAt: clock.time,
        endedAt: null,
        endedOn: null, outcome: null,
      })
    : null
  return { game, playthrough }
}

describe('add', () => {
  it('with an open session: attaches to the current game, its playthrough and the session', async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const session = await repos.sessions.start(ff7.playthrough!.id)
    clock.time = at(20)
    const e = await repos.logEntries.add({ text: ' Aerith!  ', type: 'thought' })
    expect(e).toMatchObject({
      gameId: ff7.game.id,
      playthroughId: ff7.playthrough!.id,
      sessionId: session.id,
      loggedAt: at(20),
      text: 'Aerith!',
      type: 'thought',
    })
  })

  it('without an open session: no session, and none is started', async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const e = await repos.logEntries.add({ text: 'Plan: grind materia' })
    expect(e).toMatchObject({ gameId: ff7.game.id, playthroughId: ff7.playthrough!.id, sessionId: null, type: null })
    expect(await repos.sessions.list()).toEqual([])
  })

  it('goes to the game passed in, with no playthrough if it has none', async () => {
    await seedGame('Final Fantasy VII')
    const silksong = await seedGame('Silksong', 'watchlist', false)
    const e = await repos.logEntries.add({ text: 'Trailer looks great', gameId: silksong.game.id })
    expect(e).toMatchObject({ gameId: silksong.game.id, playthroughId: null, sessionId: null })
  })

  it("doesn't attach another game's open session (pinned game differs)", async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const nineSols = await seedGame('Nine Sols')
    await repos.sessions.start(nineSols.playthrough!.id)
    await repos.settings.update({ pinnedGameId: ff7.game.id })
    const e = await repos.logEntries.add({ text: 'Thinking about FF7' })
    expect(e).toMatchObject({ gameId: ff7.game.id, playthroughId: ff7.playthrough!.id, sessionId: null })
  })

  it('refuses blank text and having no current game', async () => {
    await expect(repos.logEntries.add({ text: 'Hello' })).rejects.toThrow(/no current game/)
    await seedGame('Final Fantasy VII')
    await expect(repos.logEntries.add({ text: '   ' })).rejects.toThrow(DataIntegrityError)
    expect(await repos.logEntries.list()).toEqual([])
  })
})

describe('add, from a draft started earlier', () => {
  it('keeps the start time and the session that was running then', async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const session = await repos.sessions.start(ff7.playthrough!.id)
    clock.time = at(21)
    await repos.sessions.end(session.id)
    clock.time = at(33)
    const e = await repos.logEntries.add({ text: 'Started last night', startedAt: at(20) })
    expect(e).toMatchObject({ sessionId: session.id, loggedAt: at(20), createdAt: at(33) })
  })

  it('a start time in the future (the phone clock was changed) counts as now', async () => {
    await seedGame('Final Fantasy VII')
    const e = await repos.logEntries.add({ text: 'x', startedAt: at(30) })
    expect(e.loggedAt).toBe(at(19))
  })
})

describe('edit', () => {
  it('changes text and type, keeping the links', async () => {
    await seedGame('Final Fantasy VII')
    const e = await repos.logEntries.add({ text: 'first draft' })
    clock.time = at(21)
    const edited = await repos.logEntries.edit(e.id, { text: 'second draft ', type: 'nextSessionNote' })
    expect(edited).toMatchObject({
      text: 'second draft',
      type: 'nextSessionNote',
      playthroughId: e.playthroughId,
      sessionId: null,
      loggedAt: e.loggedAt,
      updatedAt: at(21),
    })
    await expect(repos.logEntries.edit(e.id, { text: '' })).rejects.toThrow(/blank/)
  })

  it("moves to a session and takes that session's playthrough; null removes the session", async () => {
    const { game } = await seedGame('Final Fantasy VII', 'playing', false)
    const e = await repos.logEntries.add({ text: 'Before I made a playthrough' })
    expect(e.playthroughId).toBeNull()
    const run = await repos.playthroughs.create({
      gameId: game.id,
      platform: 'PS5',
      label: '',
      startedAt: at(19),
      endedAt: null,
      endedOn: null, outcome: null,
    })
    const session = await repos.sessions.start(run.id)
    const moved = await repos.logEntries.edit(e.id, { sessionId: session.id })
    expect(moved).toMatchObject({ playthroughId: run.id, sessionId: session.id })
    const cleared = await repos.logEntries.edit(e.id, { sessionId: null })
    expect(cleared).toMatchObject({ playthroughId: run.id, sessionId: null })
  })

  it("refuses another game's session and a deleted entry", async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const nineSols = await seedGame('Nine Sols')
    const e = await repos.logEntries.add({ text: 'note', gameId: ff7.game.id })
    const other = await repos.sessions.start(nineSols.playthrough!.id)
    await expect(repos.logEntries.edit(e.id, { sessionId: other.id })).rejects.toThrow(DataIntegrityError)
    await repos.logEntries.softDelete(e.id)
    await expect(repos.logEntries.edit(e.id, { text: 'x' })).rejects.toThrow(RecordNotFoundError)
  })
})

describe('setDone', () => {
  it('marks a next-session note done now, and takes it back', async () => {
    await seedGame('Final Fantasy VII')
    const e = await repos.logEntries.add({ text: 'Mythril Mine', type: 'nextSessionNote' })
    expect(e.doneAt).toBeNull()
    clock.time = at(21)
    expect(await repos.logEntries.setDone(e.id, true)).toMatchObject({ ...e, doneAt: at(21), updatedAt: at(21) })
    expect(await repos.logEntries.setDone(e.id, false)).toMatchObject({ doneAt: null })
  })

  it('refuses a note that is not a next-session note, and a deleted one', async () => {
    await seedGame('Final Fantasy VII')
    const thought = await repos.logEntries.add({ text: 'Hm', type: 'thought' })
    await expect(repos.logEntries.setDone(thought.id, true)).rejects.toThrow(DataIntegrityError)
    const next = await repos.logEntries.add({ text: 'Mythril Mine', type: 'nextSessionNote' })
    await repos.logEntries.softDelete(next.id)
    await expect(repos.logEntries.setDone(next.id, true)).rejects.toThrow(RecordNotFoundError)
  })

  it('an edit that changes the type clears the mark; other edits keep it', async () => {
    await seedGame('Final Fantasy VII')
    const e = await repos.logEntries.add({ text: 'Mythril Mine', type: 'nextSessionNote' })
    await repos.logEntries.setDone(e.id, true)
    expect(await repos.logEntries.edit(e.id, { text: 'The Mythril Mine', type: 'nextSessionNote' })).toMatchObject({ doneAt: at(19) })
    expect(await repos.logEntries.edit(e.id, { type: 'thought' })).toMatchObject({ doneAt: null })
  })
})

describe('delete + undo', () => {
  it('soft-deletes the entry and restore brings it back unchanged', async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const session = await repos.sessions.start(ff7.playthrough!.id)
    const e = await repos.logEntries.add({ text: 'Undo me' })
    clock.time = at(20)
    await repos.logEntries.softDelete(e.id)
    expect(await repos.logEntries.list()).toEqual([])
    expect(await repos.logEntries.get(e.id, { includeDeleted: true })).toMatchObject({ deletedAt: at(20) })
    clock.time = at(20, 1)
    await repos.logEntries.restore(e.id)
    expect(await repos.logEntries.get(e.id)).toMatchObject({
      text: 'Undo me',
      sessionId: session.id,
      deletedAt: null,
      updatedAt: at(20, 1),
    })
  })

  it("keeps a note whose session was deleted; it can still be edited and undone", async () => {
    const ff7 = await seedGame('Final Fantasy VII')
    const session = await repos.sessions.start(ff7.playthrough!.id)
    const e = await repos.logEntries.add({ text: 'Survives' })
    await repos.sessions.softDelete(session.id)
    expect(await repos.logEntries.get(e.id)).toMatchObject({ sessionId: session.id, deletedAt: null })
    await repos.logEntries.edit(e.id, { text: 'Still here' })
    await repos.logEntries.softDelete(e.id)
    await repos.logEntries.restore(e.id)
    expect(await repos.logEntries.get(e.id)).toMatchObject({ text: 'Still here' })
  })
})
