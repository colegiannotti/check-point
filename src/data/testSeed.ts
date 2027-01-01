// Test helper (not a test file): fills a database with at least one record in
// every table, for the export and import tests. Not used by the app.

import type { Repos } from './repo'

/** One record (or more) in every table, plus a soft-deleted game, entry and clock reading. */
export async function seedEverything(repos: Repos, clock: { time: string }, at: (hh: number, mm?: number) => string) {
  const newGame = (title: string, stage: 'playing' | 'backlog') =>
    repos.games.create({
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
  const ff7 = await newGame('Final Fantasy VII', 'playing')
  const dropped = await newGame('Deleted Game', 'backlog')
  const playthrough = await repos.playthroughs.create({
    gameId: ff7.id,
    platform: 'PS5',
    label: '',
    startedAt: at(12),
    endedAt: null,
    endedOn: null, outcome: null,
  })
  const session = await repos.sessions.start(playthrough.id)
  const reading = await repos.clockReadings.record({
    playthroughId: playthrough.id,
    sessionId: session.id,
    inGameMinutes: 1930,
    takenAt: at(12),
    source: 'sessionStart',
  })
  const noSessionReading = await repos.clockReadings.record({
    playthroughId: playthrough.id,
    sessionId: null,
    inGameMinutes: 1900,
    takenAt: at(11),
    source: 'manual',
  })
  clock.time = at(13)
  const entry = await repos.logEntries.add({ text: 'Aerith!', type: 'thought' })
  const deletedEntry = await repos.logEntries.add({ text: 'typo' })
  await repos.logEntries.softDelete(deletedEntry.id)
  await repos.clockReadings.softDelete(noSessionReading.id)
  await repos.sessions.end(session.id)
  const category = await repos.rubricCategories.create({ name: 'Story', displayOrder: 1 })
  const subcategory = await repos.rubricSubcategories.create({
    categoryId: category.id,
    name: 'Writing',
    maxPoints: 10,
    displayOrder: 1,
  })
  const score = await repos.rubricScores.create({
    gameId: ff7.id,
    subcategoryId: subcategory.id,
    points: 9,
    maxPointsAtScoring: 10,
  })
  await repos.settings.update({ sessionMaxMinutes: 180 })
  await repos.games.softDelete(dropped.id)
  return { ff7, dropped, playthrough, session, reading, noSessionReading, entry, deletedEntry, category, subcategory, score }
}
