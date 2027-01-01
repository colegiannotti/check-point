// Node has no IndexedDB, so this import installs an in-memory one (fake-indexeddb).
import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SETTINGS_ID } from '../logic'
import { CheckpointDB, DB_VERSION, SCHEMA_V1 } from './db'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import { createRepos, type Repos } from './repo'

/** 2026-12-15 at hh:mm UTC (hours may exceed 23). */
const at = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 15, hh, mm)).toISOString()

// A clock the test sets by hand: `clock.time = at(21)` moves "now".
const clock = { time: at(19) }

function fakeIds() {
  let n = 0
  return () => `id-${++n}`
}

let db: CheckpointDB
let repos: Repos
let dbCount = 0

beforeEach(() => {
  clock.time = at(19)
  db = new CheckpointDB(`checkpoint-sessions-test-${++dbCount}`)
  repos = createRepos(db, { now: () => clock.time, newId: fakeIds() })
})

afterEach(async () => {
  await db.delete()
})

async function seedPlaythrough(title = 'Final Fantasy VII') {
  const game = await repos.games.create({
    title,
    coverArtUrl: null,
    stage: 'playing',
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
  const playthrough = await repos.playthroughs.create({
    gameId: game.id,
    platform: null,
    label: '',
    startedAt: at(1),
    endedAt: null,
    endedOn: null, outcome: null,
  })
  return { game, playthrough }
}

const openCount = async () => (await repos.sessions.list()).filter((s) => s.endedAt === null).length

describe('start', () => {
  it('creates an open session starting now', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    expect(s).toMatchObject({
      playthroughId: playthrough.id,
      startedAt: at(19),
      endedAt: null,
      endState: 'known',
      stillPlayingAt: null,
    })
  })

  it('ends the open session first, at now (one open session at a time)', async () => {
    const ff7 = await seedPlaythrough()
    const nineSols = await seedPlaythrough('Nine Sols')
    const first = await repos.sessions.start(ff7.playthrough.id)
    clock.time = at(20, 30)
    const second = await repos.sessions.start(nineSols.playthrough.id)
    expect(await repos.sessions.get(first.id)).toMatchObject({ endedAt: at(20, 30), endState: 'known' })
    expect(second.startedAt).toBe(at(20, 30))
    expect(await openCount()).toBe(1)
  })

  it('auto-closes a forgotten session instead of ending it at now', async () => {
    const { playthrough } = await seedPlaythrough()
    const forgotten = await repos.sessions.start(playthrough.id)
    clock.time = at(40) // next day
    await repos.sessions.start(playthrough.id)
    expect(await repos.sessions.get(forgotten.id)).toMatchObject({ endedAt: at(23, 10), endState: 'unchecked' })
  })

  it('changes nothing if the new session is refused', async () => {
    const ff7 = await seedPlaythrough()
    const open = await repos.sessions.start(ff7.playthrough.id)
    await expect(repos.sessions.start('missing-playthrough')).rejects.toThrow(DataIntegrityError)
    expect(await repos.sessions.get(open.id)).toMatchObject({ endedAt: null })
  })
})

describe('end', () => {
  it('ends by hand at now', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(21, 15)
    expect(await repos.sessions.end(s.id)).toMatchObject({ endedAt: at(21, 15), endState: 'known' })
  })

  it('uses the session max from settings', async () => {
    await repos.settings.update({ sessionMaxMinutes: 60 })
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(21)
    expect(await repos.sessions.end(s.id)).toMatchObject({ endedAt: at(20, 10), endState: 'unchecked' })
  })

  it('refuses an ended or unknown session', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    await repos.sessions.end(s.id)
    await expect(repos.sessions.end(s.id)).rejects.toThrow(DataIntegrityError)
    await expect(repos.sessions.end('nope')).rejects.toThrow(RecordNotFoundError)
  })
})

describe('confirmStillPlaying', () => {
  it('stores the tap, which pushes the auto-close out by one max', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(23, 5)
    expect(await repos.sessions.confirmStillPlaying(s.id)).toMatchObject({ stillPlayingAt: at(23, 5) })
    // Without the Yes, ending at 23:30 would auto-close at 23:10.
    clock.time = at(23, 30)
    expect(await repos.sessions.end(s.id)).toMatchObject({ endedAt: at(23, 30), endState: 'known' })
  })

  it('is refused after the auto-close deadline', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(23, 10)
    await expect(repos.sessions.confirmStillPlaying(s.id)).rejects.toThrow(DataIntegrityError)
  })
})

describe('autoCloseOverdue (the app-open check)', () => {
  it('returns [] with no open session', async () => {
    await seedPlaythrough()
    expect(await repos.sessions.autoCloseOverdue()).toEqual([])
  })

  it('leaves a session alone before its deadline', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id) // 19:00, deadline 23:10
    clock.time = at(23, 9)
    expect(await repos.sessions.autoCloseOverdue()).toEqual([])
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: null, endState: 'known' })
  })

  it('after the deadline, closes it with the auto-close end time and returns it', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(24 + 9) // next morning
    const closed = await repos.sessions.autoCloseOverdue()
    expect(closed).toEqual([expect.objectContaining({ id: s.id, endedAt: at(23, 10), endState: 'unchecked' })])
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: at(23, 10), endState: 'unchecked' })
    expect(await openCount()).toBe(0)
  })

  it('uses the session max from settings and the last Yes', async () => {
    await repos.settings.update({ sessionMaxMinutes: 60 })
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id) // prompt 20:00
    clock.time = at(20, 5)
    await repos.sessions.confirmStillPlaying(s.id) // next prompt 21:05, deadline 21:15
    clock.time = at(22)
    const [closed] = await repos.sessions.autoCloseOverdue()
    expect(closed).toMatchObject({ id: s.id, endedAt: at(21, 15), endState: 'unchecked' })
  })

  it('a second run closes nothing more', async () => {
    const { playthrough } = await seedPlaythrough()
    await repos.sessions.start(playthrough.id)
    clock.time = at(30)
    expect(await repos.sessions.autoCloseOverdue()).toHaveLength(1)
    expect(await repos.sessions.autoCloseOverdue()).toEqual([])
  })
})

describe('reviewAutoClose (checking an auto-closed session)', () => {
  async function forgotten() {
    const { playthrough } = await seedPlaythrough()
    const { id } = await repos.sessions.start(playthrough.id) // 19:00, auto-closes 23:10
    clock.time = at(33)
    await repos.sessions.autoCloseOverdue()
    return id
  }

  it('accepting it as is keeps the end time, clears the flag and adds no reading', async () => {
    const id = await forgotten()
    await repos.sessions.reviewAutoClose(id)
    expect(await repos.sessions.get(id)).toMatchObject({ endedAt: at(23, 10), endState: 'known' })
    expect(await repos.clockReadings.list()).toEqual([])
  })

  it('saves a corrected end time, with the clock reading at that same time', async () => {
    const id = await forgotten()
    await repos.sessions.reviewAutoClose(id, { endedAt: at(21), clockMinutes: 500 })
    const saved = await repos.sessions.get(id)
    expect(saved).toMatchObject({ endedAt: at(21), endState: 'known' })
    expect(await repos.clockReadings.list()).toMatchObject([
      { playthroughId: saved!.playthroughId, sessionId: id, inGameMinutes: 500, takenAt: at(21), source: 'sessionEnd' },
    ])
  })

  it('refuses a future end, an end before the start and a bad clock, saving nothing', async () => {
    const id = await forgotten()
    await expect(repos.sessions.reviewAutoClose(id, { endedAt: at(34) })).rejects.toThrow(/up to now/)
    await expect(repos.sessions.reviewAutoClose(id, { endedAt: at(18) })).rejects.toThrow(/before startedAt/)
    await expect(repos.sessions.reviewAutoClose(id, { clockMinutes: 1.5 })).rejects.toThrow(/whole minutes/)
    expect(await repos.sessions.get(id)).toMatchObject({ endedAt: at(23, 10), endState: 'unchecked' })
    expect(await repos.clockReadings.list()).toEqual([])
  })

  it('end with unchecked: ended at that time, but waiting to be checked', async () => {
    const { playthrough } = await seedPlaythrough()
    const { id } = await repos.sessions.start(playthrough.id)
    clock.time = at(23, 2)
    expect(await repos.sessions.end(id, { unchecked: true })).toMatchObject({ endedAt: at(23, 2), endState: 'unchecked' })
    await repos.sessions.reviewAutoClose(id, { endedAt: at(21) })
    expect(await repos.sessions.get(id)).toMatchObject({ endedAt: at(21), endState: 'known' })
  })

  it('refuses a session that is not waiting to be checked', async () => {
    const id = await forgotten()
    await repos.sessions.reviewAutoClose(id)
    await expect(repos.sessions.reviewAutoClose(id, { endedAt: at(20) })).rejects.toThrow(/waiting to be checked/)
  })
})

describe('postpone and markUntimed (Later and Not sure)', () => {
  async function forgotten() {
    const { playthrough } = await seedPlaythrough()
    const { id } = await repos.sessions.start(playthrough.id) // 19:00, auto-closes 23:10
    clock.time = at(33)
    await repos.sessions.autoCloseOverdue()
    return id
  }

  it('Later keeps the session waiting, and it can still be answered', async () => {
    const id = await forgotten()
    await repos.sessions.postpone(id)
    expect(await repos.sessions.get(id)).toMatchObject({ endedAt: at(23, 10), endState: 'later' })
    await repos.sessions.reviewAutoClose(id, { endedAt: at(21) })
    expect(await repos.sessions.get(id)).toMatchObject({ endedAt: at(21), endState: 'known' })
  })

  it('Not sure marks it untimed, keeping a clock time that was typed', async () => {
    const id = await forgotten()
    await repos.sessions.markUntimed(id, { clockMinutes: 300 })
    expect(await repos.sessions.get(id)).toMatchObject({ endState: 'untimed' })
    expect(await repos.clockReadings.list()).toMatchObject([{ sessionId: id, inGameMinutes: 300, takenAt: at(23, 10) }])
  })

  it('undo puts back the state it had, and takes the clock time back', async () => {
    const id = await forgotten()
    const first = await repos.sessions.markUntimed(id, { clockMinutes: 300 })
    await repos.sessions.undoUntimed(first)
    expect(await repos.sessions.get(id)).toMatchObject({ endState: 'unchecked' })
    expect(await repos.clockReadings.list()).toEqual([])

    await repos.sessions.postpone(id)
    await repos.sessions.undoUntimed(await repos.sessions.markUntimed(id))
    expect(await repos.sessions.get(id)).toMatchObject({ endState: 'later' })
  })

  it('refuses a session that is not waiting, and a bad clock, saving nothing', async () => {
    const id = await forgotten()
    await expect(repos.sessions.markUntimed(id, { clockMinutes: -1 })).rejects.toThrow(/whole minutes/)
    expect(await repos.sessions.get(id)).toMatchObject({ endState: 'unchecked' })
    await repos.sessions.reviewAutoClose(id)
    await expect(repos.sessions.postpone(id)).rejects.toThrow(/waiting to be checked/)
    await expect(repos.sessions.markUntimed(id)).rejects.toThrow(/waiting to be checked/)
  })
})

describe('session rules on the standard calls', () => {
  it('refuses creating a second open session', async () => {
    const { playthrough } = await seedPlaythrough()
    await repos.sessions.start(playthrough.id)
    await expect(
      repos.sessions.create({
        playthroughId: playthrough.id,
        startedAt: at(19),
        endedAt: null,
        endState: 'known',
        stillPlayingAt: null,
      }),
    ).rejects.toThrow(/already open/)
  })

  it('refuses reopening an ended session while another is open', async () => {
    const { playthrough } = await seedPlaythrough()
    const first = await repos.sessions.start(playthrough.id)
    await repos.sessions.start(playthrough.id)
    await expect(repos.sessions.update(first.id, { endedAt: null })).rejects.toThrow(/already open/)
  })

  it('refuses an end time before the start', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    await expect(repos.sessions.update(s.id, { endedAt: at(18) })).rejects.toThrow(/before startedAt/)
  })

  it('refuses an undo that would bring back a second open session, and rolls it back', async () => {
    const ff7 = await seedPlaythrough()
    const nineSols = await seedPlaythrough('Nine Sols')
    await repos.sessions.start(ff7.playthrough.id)
    await repos.games.softDelete(ff7.game.id) // its open session goes with it
    await repos.sessions.start(nineSols.playthrough.id)
    await expect(repos.games.restore(ff7.game.id)).rejects.toThrow(/two sessions open/)
    expect(await repos.games.get(ff7.game.id)).toBeUndefined()
    expect(await openCount()).toBe(1)
  })
})

describe('schema migrations', () => {
  const stored = { playthroughId: 'p1', startedAt: at(19), endedAt: at(20) }

  it('version 1: sessions get a null stillPlayingAt and an endState', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const v1 = new Dexie(name)
    v1.version(1).stores(SCHEMA_V1)
    await v1.table('sessions').add({ id: 's1', ...stored, autoClosed: false })
    v1.close()

    const current = new CheckpointDB(name)
    expect(await current.sessions.get('s1')).toEqual({ id: 's1', ...stored, stillPlayingAt: null, endState: 'known' })
    await current.delete()
  })

  it('version 2: autoClosed becomes endState, and an unchecked session still waits', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const v2 = new Dexie(name)
    v2.version(2).stores(SCHEMA_V1)
    await v2.table('sessions').bulkAdd([
      { id: 'checked', ...stored, stillPlayingAt: null, autoClosed: false },
      { id: 'waiting', ...stored, stillPlayingAt: at(19, 30), autoClosed: true },
    ])
    v2.close()

    const current = new CheckpointDB(name)
    expect(await current.sessions.toArray()).toEqual([
      { id: 'checked', ...stored, stillPlayingAt: null, endState: 'known' },
      { id: 'waiting', ...stored, stillPlayingAt: at(19, 30), endState: 'unchecked' },
    ])
    expect(current.verno).toBe(DB_VERSION)
    await current.delete()
  })

  it('version 3: notes get a null doneAt and keep everything else', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const note = { id: 'e1', gameId: 'g1', loggedAt: at(20), text: 'Mythril Mine', type: 'nextSessionNote', updatedAt: at(20) }
    const v3 = new Dexie(name)
    v3.version(3).stores(SCHEMA_V1)
    await v3.table('logEntries').add(note)
    v3.close()

    const current = new CheckpointDB(name)
    expect(await current.logEntries.get('e1')).toEqual({ ...note, doneAt: null })
    await current.delete()
  })

  it('version 4: games follow the logging setting, and a saved setting stays Start and End', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const game = { id: 'g1', title: 'Final Fantasy VII', stage: 'playing', updatedAt: at(20) }
    const settings = { id: SETTINGS_ID, sessionMaxMinutes: 180, pinnedGameId: 'g1', updatedAt: at(20) }
    const v4 = new Dexie(name)
    v4.version(4).stores(SCHEMA_V1)
    await v4.table('games').add(game)
    await v4.table('settings').add(settings)
    v4.close()

    const current = new CheckpointDB(name)
    expect(await current.games.get('g1')).toEqual({ ...game, loggingStyle: null, endless: false, platform: null })
    expect(await current.settings.toArray()).toEqual([{ ...settings, loggingStyle: 'startEnd', weeklyDay: 0, weeklyCheckedAt: null }])
    await current.delete()
  })

  it('version 8: playthroughs get no rough end date, and keep everything else', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const done = { id: 'p1', gameId: 'g1', platform: 'PS5', label: 'NG+', startedAt: at(18), endedAt: at(20), outcome: 'finished', updatedAt: at(20) }
    const going = { ...done, id: 'p2', endedAt: null, outcome: null }
    const v8 = new Dexie(name)
    v8.version(8).stores(SCHEMA_V1)
    await v8.table('playthroughs').bulkAdd([done, going])
    v8.close()

    const current = new CheckpointDB(name)
    expect(await current.playthroughs.toArray()).toEqual([{ ...done, endedOn: null }, { ...going, endedOn: null }])
    await current.delete()
  })

  it('version 5: games are not endless, and keep everything else', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const game = { id: 'g1', title: 'Balatro', stage: 'playing', loggingStyle: 'onStop', updatedAt: at(20) }
    const v5 = new Dexie(name)
    v5.version(5).stores(SCHEMA_V1)
    await v5.table('games').add(game)
    v5.close()

    const current = new CheckpointDB(name)
    expect(await current.games.get('g1')).toEqual({ ...game, endless: false, platform: null })
    await current.delete()
  })

  it('version 6: no platform was known for a game, and it keeps everything else', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const game = { id: 'g1', title: 'Tunic', stage: 'backlog', loggingStyle: null, endless: true, updatedAt: at(20) }
    const v6 = new Dexie(name)
    v6.version(6).stores(SCHEMA_V1)
    await v6.table('games').add(game)
    v6.close()

    const current = new CheckpointDB(name)
    expect(await current.games.get('g1')).toEqual({ ...game, platform: null })
    await current.delete()
  })

  it('version 7: saved settings get Sunday and no check-in yet, and keep everything else', async () => {
    const name = `checkpoint-migration-test-${++dbCount}`
    const settings = { id: SETTINGS_ID, sessionMaxMinutes: 180, pinnedGameId: null, loggingStyle: 'onStop', updatedAt: at(20) }
    const v7 = new Dexie(name)
    v7.version(7).stores(SCHEMA_V1)
    await v7.table('settings').add(settings)
    v7.close()

    const current = new CheckpointDB(name)
    expect(await current.settings.toArray()).toEqual([{ ...settings, weeklyDay: 0, weeklyCheckedAt: null }])
    await current.delete()
  })
})

describe('start with a clock reading', () => {
  it('saves the reading on the new session, at the exact start time', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id, { clockMinutes: 1129 })
    const readings = await repos.clockReadings.list()
    expect(readings).toHaveLength(1)
    expect(readings[0]).toMatchObject({
      playthroughId: playthrough.id,
      sessionId: s.id,
      inGameMinutes: 1129,
      takenAt: s.startedAt,
      source: 'sessionStart',
    })
  })

  it('accepts 0 (a new save), and saves no reading when skipped', async () => {
    const { playthrough } = await seedPlaythrough()
    await repos.sessions.start(playthrough.id, { clockMinutes: 0 })
    expect((await repos.clockReadings.list()).map((r) => r.inGameMinutes)).toEqual([0])
    clock.time = at(20)
    const skipped = await repos.sessions.start(playthrough.id)
    expect(skipped.endedAt).toBeNull()
    expect(await repos.clockReadings.list()).toHaveLength(1)
  })

  it('for another game: ends the open session and puts the reading on the new game', async () => {
    const ff7 = await seedPlaythrough()
    const nineSols = await seedPlaythrough('Nine Sols')
    const first = await repos.sessions.start(ff7.playthrough.id)
    clock.time = at(20, 30)
    const second = await repos.sessions.start(nineSols.playthrough.id, { clockMinutes: 300 })
    expect(await repos.sessions.get(first.id)).toMatchObject({ endedAt: at(20, 30) })
    expect(await repos.clockReadings.list()).toMatchObject([{ playthroughId: nineSols.playthrough.id, sessionId: second.id }])
    expect(await openCount()).toBe(1)
  })

  it.each([-1, 1.5, Number.NaN])('refuses a reading of %s and changes nothing', async (clockMinutes) => {
    const { playthrough } = await seedPlaythrough()
    const first = await repos.sessions.start(playthrough.id)
    clock.time = at(20)
    await expect(repos.sessions.start(playthrough.id, { clockMinutes })).rejects.toThrow(DataIntegrityError)
    expect(await repos.sessions.list()).toHaveLength(1)
    expect((await repos.sessions.get(first.id))?.endedAt).toBeNull()
    expect(await repos.clockReadings.list()).toHaveLength(0)
  })
})

describe('end with a clock reading and a set end time', () => {
  it('saves both, with the reading at the exact end time', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(20, 5) // confirmed 5 minutes after opening the End screen
    const ended = await repos.sessions.end(s.id, { endedAt: at(20), clockMinutes: 1189 })
    expect(ended).toMatchObject({ endedAt: at(20), endState: 'known' })
    expect(await repos.clockReadings.list()).toMatchObject([
      { playthroughId: playthrough.id, sessionId: s.id, inGameMinutes: 1189, takenAt: at(20), source: 'sessionEnd' },
    ])
  })

  it('without a clock reading saves none', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(20)
    expect(await repos.sessions.end(s.id)).toMatchObject({ endedAt: at(20) })
    expect(await repos.clockReadings.list()).toHaveLength(0)
  })

  it('judges the auto-close deadline at the set end time, not at the confirming tap', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(30) // screen left open overnight
    expect(await repos.sessions.end(s.id, { endedAt: at(21) })).toMatchObject({ endedAt: at(21), endState: 'known' })
  })

  it.each([
    ['a future end time', { endedAt: at(22) }],
    ['an end time before the start', { endedAt: at(18) }],
    ['an unreadable end time', { endedAt: 'soon' }],
    ['a negative clock', { clockMinutes: -1 }],
    ['a fractional clock', { clockMinutes: 1.5 }],
  ])('refuses %s and leaves the session open', async (_name, options) => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(20)
    await expect(repos.sessions.end(s.id, options)).rejects.toThrow(DataIntegrityError)
    expect(await openCount()).toBe(1)
    expect(await repos.clockReadings.list()).toHaveLength(0)
  })
})

describe('addStartClock', () => {
  it('saves the clock time at the session start, so none of the session is counted twice', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(19, 2)
    const reading = await repos.sessions.addStartClock(s.id, 505)
    expect(reading).toMatchObject({
      playthroughId: playthrough.id, sessionId: s.id, inGameMinutes: 505, takenAt: at(19), source: 'sessionStart',
    })
    await expect(repos.sessions.addStartClock(s.id, 1.5)).rejects.toThrow(DataIntegrityError)
    await expect(repos.sessions.addStartClock('nope', 5)).rejects.toThrow(RecordNotFoundError)
  })
})

describe('finish and undoFinish (the stop screen)', () => {
  /** A session 19:00 to 20:00, and the stop screen answered at 20:05. */
  async function ended() {
    const { game, playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    clock.time = at(20)
    await repos.sessions.end(s.id)
    clock.time = at(20, 5)
    return { game, playthrough, s }
  }

  it('puts the note and clock time on that session, though it has ended', async () => {
    const { game, playthrough, s } = await ended()
    await repos.sessions.finish(s.id, { note: { text: ' Mythril Mine ', startedAt: at(20, 1) }, clockMinutes: 565 })
    expect(await repos.logEntries.list()).toMatchObject([
      { gameId: game.id, playthroughId: playthrough.id, sessionId: s.id, text: 'Mythril Mine', type: 'nextSessionNote', loggedAt: at(20, 1) },
    ])
    expect(await repos.clockReadings.list()).toMatchObject([
      { sessionId: s.id, inGameMinutes: 565, takenAt: at(20), source: 'sessionEnd' },
    ])
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: at(20) })
  })

  it('with nothing entered, writes nothing', async () => {
    const { s } = await ended()
    await repos.sessions.finish(s.id, {})
    expect(await repos.logEntries.list()).toEqual([])
    expect(await repos.clockReadings.list()).toEqual([])
    expect((await repos.sessions.get(s.id))?.updatedAt).toBe(at(20))
  })

  it('a chosen length moves the end, and the clock time goes with it', async () => {
    const { s } = await ended()
    await repos.sessions.finish(s.id, { clockMinutes: 535, endedAt: at(19, 30) })
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: at(19, 30) })
    expect(await repos.clockReadings.list()).toMatchObject([{ takenAt: at(19, 30) }])
  })

  it('a chosen length answers an unchecked session, and undo makes it wait again', async () => {
    const { s } = await ended()
    await repos.sessions.update(s.id, { endState: 'unchecked' })
    await repos.sessions.finish(s.id, { clockMinutes: 535 })
    expect(await repos.sessions.get(s.id)).toMatchObject({ endState: 'unchecked' })
    const finished = await repos.sessions.finish(s.id, { endedAt: at(19, 30) })
    expect(await repos.sessions.get(s.id)).toMatchObject({ endState: 'known' })
    await repos.sessions.undoFinish(finished)
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: at(20), endState: 'unchecked' })
  })

  it('undoFinish takes it all back and keeps the session ended', async () => {
    const { s } = await ended()
    const finished = await repos.sessions.finish(s.id, {
      note: { text: 'Mythril Mine', startedAt: at(20, 1) }, clockMinutes: 535, endedAt: at(19, 30),
    })
    await repos.sessions.undoFinish(finished)
    expect(await repos.logEntries.list()).toEqual([])
    expect(await repos.clockReadings.list()).toEqual([])
    expect(await repos.sessions.get(s.id)).toMatchObject({ endedAt: at(20) })
  })

  it('refuses a running session and a bad clock, and then saves none of it', async () => {
    const { playthrough, s } = await ended()
    const note = { text: 'Mythril Mine', startedAt: at(20, 1) }
    await expect(repos.sessions.finish(s.id, { note, clockMinutes: -1 })).rejects.toThrow(DataIntegrityError)
    await expect(repos.sessions.finish(s.id, { note, endedAt: at(18) })).rejects.toThrow(DataIntegrityError)
    const running = await repos.sessions.start(playthrough.id)
    await expect(repos.sessions.finish(running.id, { note })).rejects.toThrow(/hasn't ended/)
    expect(await repos.logEntries.list()).toEqual([])
  })
})

describe('reopen (Undo on End)', () => {
  it('makes the session run again, unless another one is running', async () => {
    const { playthrough } = await seedPlaythrough()
    const s = await repos.sessions.start(playthrough.id)
    await repos.sessions.end(s.id)
    expect(await repos.sessions.reopen(s.id)).toMatchObject({ endedAt: null, endState: 'known' })
    await repos.sessions.end(s.id)
    await repos.sessions.start(playthrough.id)
    await expect(repos.sessions.reopen(s.id)).rejects.toThrow(DataIntegrityError)
  })
})
