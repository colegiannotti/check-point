// Sample data: the SPEC "Sample data" set, for trying the app in development.
//
// FF7 is the current game (open playthrough, past sessions, clock readings,
// notes); Nine Sols is finished and scored; Factorio was dropped; Baldur's
// Gate 3 is up next; Slice & Dice waits in the backlog. Plus a 4-category rubric.
//
// Safety: it only writes into a completely empty database (any record in any
// table, even a soft-deleted one or the settings record, means "not empty"),
// and the whole seed is one transaction, so it can never mix with real data or
// stop halfway. src/main.tsx calls it on start only in dev and PR preview
// builds (`__SEED_SAMPLE_DATA__`, see src/logic/sampleDataPolicy.ts); builds of
// main drop the call and this module.
//
// Everything goes through the normal repos, so every link rule is checked,
// and every time counts back from `now`, so the dashboard looks recent
// whenever you seed.

import { DEFAULT_SETTINGS, type Id, type Timestamp } from '../logic'
import type { CheckpointDB } from './db'
import { createRepos, type RepoOptions } from './repo'

export interface SampleDataOptions {
  /** The current time (ISO UTC). Sample times count back from it. */
  now: Timestamp
  /** New record id. Default: crypto.randomUUID(). Tests pass a counter. */
  newId?: RepoOptions['newId']
}

/** Title of the game the sample set makes current. */
export const SAMPLE_CURRENT_GAME_TITLE = 'Final Fantasy VII'

/** Title of the sample set's top up-next game. */
export const SAMPLE_UP_NEXT_TITLE = "Baldur's Gate 3"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** True when no table holds any record at all (deleted ones and settings count). */
export async function isDatabaseEmpty(db: CheckpointDB): Promise<boolean> {
  const counts = await Promise.all(db.tables.map((t) => t.count()))
  return counts.every((n) => n === 0)
}

/**
 * Fill an empty database with the sample set. Returns true if it seeded,
 * false (and writes nothing) if the database already had any record.
 */
export async function seedSampleData(db: CheckpointDB, { now, newId }: SampleDataOptions): Promise<boolean> {
  const end = Date.parse(now)
  if (Number.isNaN(end)) throw new Error(`seedSampleData: now is not a time: ${now}`)

  // The repos read this clock, so each record gets a believable createdAt,
  // session times and loggedAt. `at(days, minutes)` = that long before now.
  let clock = now
  const at = (daysAgo: number, minutesAgo = 0) => new Date(end - daysAgo * DAY - minutesAgo * MINUTE).toISOString()
  const setTime = (time: Timestamp) => {
    clock = time
  }
  const repos = createRepos(db, { now: () => clock, newId })

  return db.transaction('rw', db.tables, async () => {
    if (!(await isDatabaseEmpty(db))) return false

    // --- Rubric: 4 categories, 2 subcategories each -----------------------
    setTime(at(90))
    const rubric: Record<string, { id: Id; maxPoints: number }> = {}
    const categories: [string, [string, number][]][] = [
      ['Story', [['Writing', 10], ['Characters', 10]]],
      ['Gameplay', [['Combat', 10], ['Progression', 5]]],
      ['Presentation', [['Art direction', 10], ['Performance', 5]]],
      ['Sound', [['Music', 10], ['Sound design', 5]]],
    ]
    for (const [i, [name, subs]] of categories.entries()) {
      const category = await repos.rubricCategories.create({ name, displayOrder: i + 1 })
      for (const [j, [subName, maxPoints]] of subs.entries()) {
        const sub = await repos.rubricSubcategories.create({
          categoryId: category.id,
          name: subName,
          maxPoints,
          displayOrder: j + 1,
        })
        rubric[subName] = { id: sub.id, maxPoints }
      }
    }

    // --- Games -------------------------------------------------------------
    const newGame = (title: string, fields: Partial<Parameters<typeof repos.games.create>[0]> = {}) =>
      repos.games.create({
        title,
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
        ...fields,
      })

    /** A session from `start` lasting `minutes`, with clock readings at both ends. Returns the session id. */
    const playSession = async (
      playthroughId: Id,
      start: Timestamp,
      minutes: number,
      clockAtStart: number,
      clockAtEnd: number,
      notes: { text: string; type?: 'thought' | 'planNote' | 'nextSessionNote'; gameId: Id; afterMinutes: number }[] = [],
    ) => {
      setTime(start)
      const session = await repos.sessions.start(playthroughId)
      await repos.clockReadings.record({
        playthroughId,
        sessionId: session.id,
        inGameMinutes: clockAtStart,
        takenAt: start,
        source: 'sessionStart',
      })
      const startMs = Date.parse(start)
      for (const note of notes) {
        setTime(new Date(startMs + note.afterMinutes * MINUTE).toISOString())
        await repos.logEntries.add({ text: note.text, type: note.type, gameId: note.gameId })
      }
      const endTime = new Date(startMs + minutes * MINUTE).toISOString()
      setTime(endTime)
      await repos.sessions.end(session.id)
      await repos.clockReadings.record({
        playthroughId,
        sessionId: session.id,
        inGameMinutes: clockAtEnd,
        takenAt: endTime,
        source: 'sessionEnd',
      })
      return session.id
    }

    // Slice & Dice: backlog, nothing logged yet.
    await newGame('Slice & Dice', { releaseDate: '2023-03-03' })

    // Baldur's Gate 3: up next #1, one note with no playthrough.
    setTime(at(70))
    const bg3 = await newGame(SAMPLE_UP_NEXT_TITLE, { stage: 'upNext', upNextPosition: 1, releaseDate: '2023-08-03' })
    setTime(at(20))
    await repos.logEntries.add({ gameId: bg3.id, text: 'Friend says play a custom character first, Durge on a second run.', type: 'planNote' })

    // Nine Sols: finished, one finished playthrough, reviewed, tiered, scored.
    setTime(at(60))
    const nineSols = await newGame('Nine Sols', { stage: 'playing', releaseDate: '2024-05-29' })
    const nineRun = await repos.playthroughs.create({
      gameId: nineSols.id,
      platform: 'PC',
      label: '',
      startedAt: at(60),
      endedAt: null,
      endedOn: null, outcome: null,
    })
    await playSession(nineRun.id, at(60), 150, 0, 150, [
      { gameId: nineSols.id, afterMinutes: 40, text: 'Parry timing feels like Sekiro. Love it.', type: 'thought' },
    ])
    await playSession(nineRun.id, at(52), 200, 150, 350, [
      { gameId: nineSols.id, afterMinutes: 120, text: 'Hand-drawn backgrounds are gorgeous.', type: 'thought' },
    ])
    await playSession(nineRun.id, at(45), 210, 365, 575, [
      { gameId: nineSols.id, afterMinutes: 200, text: 'Final boss took 30 tries. Worth it.', type: 'thought' },
    ])
    setTime(at(45, -220))
    await repos.playthroughs.update(nineRun.id, { endedAt: at(45, -215), outcome: 'finished' })
    await repos.games.update(nineSols.id, {
      stage: 'finished',
      tier: 'A',
      loggingStyle: null,
      endless: false,
      platform: null,
      reviewText: 'Tight parry combat, beautiful art, a story that lands. Some backtracking drags.',
    })
    const nineScores: [string, number][] = [
      ['Writing', 8],
      ['Characters', 9],
      ['Combat', 10],
      ['Progression', 4],
      ['Art direction', 10],
      ['Performance', 5],
      ['Music', 8],
      ['Sound design', 4],
    ]
    for (const [subName, points] of nineScores) {
      const sub = rubric[subName]
      await repos.rubricScores.create({ gameId: nineSols.id, subcategoryId: sub.id, points, maxPointsAtScoring: sub.maxPoints })
    }

    // Factorio: dropped, one dropped playthrough.
    setTime(at(40))
    const factorio = await newGame('Factorio', { stage: 'playing', releaseDate: '2020-08-14' })
    const factorioRun = await repos.playthroughs.create({
      gameId: factorio.id,
      platform: 'PC',
      label: '',
      startedAt: at(40),
      endedAt: null,
      endedOn: null, outcome: null,
    })
    await playSession(factorioRun.id, at(40), 230, 0, 230, [
      { gameId: factorio.id, afterMinutes: 220, text: 'Base is pure spaghetti. Not the right time for this one.', type: 'thought' },
    ])
    setTime(at(38))
    await repos.playthroughs.update(factorioRun.id, { endedAt: at(38), outcome: 'dropped' })
    await repos.games.update(factorio.id, { stage: 'dropped' })

    // Final Fantasy VII: playing and current, open playthrough.
    setTime(at(10, 10))
    const ff7 = await newGame(SAMPLE_CURRENT_GAME_TITLE, {
      stage: 'playing',
      releaseDate: '1997-01-31',
      completionGoal: 'platinum',
      trophyProgressPercent: 18,
      missableNotes: 'Yuffie and Vincent are optional; Gold Saucer date choices.',
    })
    const ff7Run = await repos.playthroughs.create({
      gameId: ff7.id,
      platform: 'PS5',
      label: '',
      startedAt: at(10),
      endedAt: null,
      endedOn: null, outcome: null,
    })
    await playSession(ff7Run.id, at(10), 125, 0, 125, [
      { gameId: ff7.id, afterMinutes: 60, text: 'The Midgar intro still holds up.', type: 'thought' },
    ])
    await playSession(ff7Run.id, at(6), 180, 130, 315, [
      { gameId: ff7.id, afterMinutes: 30, text: 'Wall Market is wild.', type: 'thought' },
      { gameId: ff7.id, afterMinutes: 170, text: 'Level up materia before leaving Midgar.', type: 'planNote' },
    ])
    // Played without starting a session; clock entered later from Game Detail.
    setTime(at(4))
    await repos.clockReadings.record({
      playthroughId: ff7Run.id,
      sessionId: null,
      inGameMinutes: 360,
      takenAt: at(4),
      source: 'manual',
    })
    await playSession(ff7Run.id, at(1), 150, 360, 505, [
      { gameId: ff7.id, afterMinutes: 90, text: 'Chocobo farm detour. Got a good one.', type: 'thought' },
      { gameId: ff7.id, afterMinutes: 148, text: 'Head to the Mythril Mine.', type: 'nextSessionNote' },
    ])
    // A note written away from the game (no open session).
    setTime(at(0, 180))
    await repos.logEntries.add({ gameId: ff7.id, text: 'Should I go for the platinum? Check the missables first.', type: 'thought' })

    return true
  })
}

/**
 * Sample-data variants for seeing each Home state on a PR preview (P2.4):
 * - full: the normal set (FF7 current).
 * - noCurrentGame: FF7 hidden (soft-deleted), so Home shows Baldur's Gate 3 up next.
 * - nothingQueued: BG3 hidden too, so Home shows "Add a game".
 * - sessionAtMax: FF7 has an open session that just reached the 4-hour max (P2.10).
 * - forgottenSession: FF7 has an open session started 10 hours ago (P2.10).
 * The rest of the set stays, so the other screens still have data.
 */
export const SAMPLE_VARIANTS = ['full', 'noCurrentGame', 'nothingQueued', 'sessionAtMax', 'forgottenSession'] as const
export type SampleVariant = (typeof SAMPLE_VARIANTS)[number]

export interface ResetSampleDataOptions extends SampleDataOptions {
  variant: SampleVariant
}

/**
 * Wipe every table and seed a sample variant, in one transaction. Destroys all
 * data, so only the preview-only Sample data buttons in Settings call it; the
 * real app's build never includes them (`__SEED_SAMPLE_DATA__`).
 */
export async function resetSampleData(db: CheckpointDB, { now, newId, variant }: ResetSampleDataOptions): Promise<void> {
  const repos = createRepos(db, { now: () => now, newId })
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    await seedSampleData(db, { now, newId })
    if (variant === 'full') return

    const games = await repos.games.list()
    if (variant === 'sessionAtMax' || variant === 'forgottenSession') {
      const ff7 = games.find((g) => g.title === SAMPLE_CURRENT_GAME_TITLE)
      const run = (await repos.playthroughs.list()).find((p) => p.gameId === ff7?.id)
      if (run === undefined) throw new Error('sample set has no current playthrough')
      const minutesAgo = variant === 'sessionAtMax' ? DEFAULT_SETTINGS.sessionMaxMinutes : 10 * 60
      await repos.sessions.create({
        playthroughId: run.id,
        startedAt: new Date(Date.parse(now) - minutesAgo * MINUTE).toISOString(),
        endedAt: null,
        endState: 'known',
        stillPlayingAt: null,
      })
      return
    }
    const hide = variant === 'noCurrentGame' ? [SAMPLE_CURRENT_GAME_TITLE] : [SAMPLE_CURRENT_GAME_TITLE, SAMPLE_UP_NEXT_TITLE]
    for (const game of games.filter((g) => hide.includes(g.title))) await repos.games.softDelete(game.id)
  })
}
