import type { Repos } from '../../data'

// Everything the current-game, playtime and session rules read. Home and the
// screens after Start and End load the same set, so they decide from the same
// facts.
export async function loadHomeRecords(repos: Repos) {
  const [games, playthroughs, sessions, entries, clockReadings, settings] = await Promise.all([
    repos.games.list(),
    repos.playthroughs.list(),
    repos.sessions.list(),
    repos.logEntries.list(),
    repos.clockReadings.list(),
    repos.settings.get(),
  ])
  const { pinnedGameId, sessionMaxMinutes, loggingStyle } = settings
  return { games, playthroughs, sessions, entries, clockReadings, pinnedGameId, sessionMaxMinutes, loggingStyle }
}

export type HomeRecords = Awaited<ReturnType<typeof loadHomeRecords>>
