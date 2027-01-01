// Current-game rule: which game Home shows and new log entries attach to.
// See SPEC.md "Current game rule".
//
// 1. Pin (provisional): a pinned game wins, unless it's deleted, finished or
//    dropped. Then the pin is stale and ignored (the setting stays stored).
// 2. Latest activity: else the "playing" game with the most recent activity.
//    Activity is anything that shows I touched the game:
//      - a playthrough starting ("Start playing" opens one, and SPEC says that
//        makes the game current, before it has any sessions or notes),
//      - a session starting or ending,
//      - a clock reading being taken,
//      - a log entry being written (with or without a session).
//    A "playing" game with no activity at all still qualifies, ranked last.
//    Not a weekly check-in's starting point: it doesn't show I played (P2.22).
//    A check-in's clock times share one moment, so there the game whose clock
//    gained most wins. Other ties go to the lowest game id so the answer never flips at random.
// 3. Else null: Home shows the empty state.
//
// The current game is never stored (it's derived), so this runs on every read.
// Deleted records are skipped. A session or clock reading reaches its game
// through its playthrough, so one whose playthrough is deleted is skipped too.
// A log entry carries its own gameId and counts on its own time, even if the
// session it points at was deleted.
//
// Removing the pin later = delete step 1 and the pinnedGameId argument.

import { clockGain, isStartingPoint } from './playtime'
import type { ClockReading, Game, Id, LogEntry, Playthrough, Session, Timestamp } from './types'

export interface CurrentGameInput {
  games: readonly Game[]
  playthroughs: readonly Playthrough[]
  sessions: readonly Session[]
  entries: readonly LogEntry[]
  clockReadings: readonly ClockReading[]
  /** The pinnedGameId setting. null = nothing pinned. */
  pinnedGameId: Id | null
}

/** Stages in which a pin no longer counts: the pin lasts until the game ends. */
const PIN_ENDING_STAGES: ReadonlySet<Game['stage']> = new Set(['finished', 'dropped'])

/** Whether a pin on this game counts. */
export function canPin(game: Pick<Game, 'stage' | 'deletedAt'>): boolean {
  return game.deletedAt === null && !PIN_ENDING_STAGES.has(game.stage)
}

/** Which game is current, or null for the empty state. */
export function currentGameId(input: CurrentGameInput): Id | null {
  const liveGames = input.games.filter((g) => g.deletedAt === null)

  // Step 1: pin.
  if (input.pinnedGameId !== null) {
    const pinned = liveGames.find((g) => g.id === input.pinnedGameId)
    if (pinned && canPin(pinned)) return pinned.id
  }

  // Step 2: latest activity among playing games.
  const playing = liveGames.filter((g) => g.stage === 'playing')
  if (playing.length === 0) return null // Step 3.

  const latest = latestActivityByGame(input)
  let best: Game | null = null
  let bestActivity: Activity | null = null
  for (const game of playing) {
    const activity = latest.get(game.id) ?? null
    if (best === null || isBetter(activity, game.id, bestActivity, best.id)) {
      best = game
      bestActivity = activity
    }
  }
  return best === null ? null : best.id
}

/** When something last happened, and how far the clock had moved if it was a clock time. */
interface Activity {
  time: Timestamp
  gained: number
}

/**
 * The latest activity per game id, from live records only.
 * Timestamps are ISO 8601 UTC strings of one fixed format, so comparing them
 * as text gives the same order as comparing the times.
 */
function latestActivityByGame(input: CurrentGameInput): Map<Id, Activity> {
  const latest = new Map<Id, Activity>()
  const note = (gameId: Id, time: Timestamp, gained = 0) => {
    const current = latest.get(gameId)
    if (current === undefined || time > current.time || (time === current.time && gained > current.gained)) {
      latest.set(gameId, { time, gained })
    }
  }

  // Playthrough id → game id, live playthroughs only.
  const gameOfPlaythrough = new Map<Id, Id>()
  for (const p of input.playthroughs) {
    if (p.deletedAt !== null) continue
    gameOfPlaythrough.set(p.id, p.gameId)
    if (p.startedAt !== null) note(p.gameId, p.startedAt)
  }

  for (const s of input.sessions) {
    const gameId = gameOfPlaythrough.get(s.playthroughId)
    if (s.deletedAt !== null || gameId === undefined) continue
    note(gameId, s.startedAt)
    if (s.endedAt !== null) note(gameId, s.endedAt)
  }

  for (const r of input.clockReadings) {
    const gameId = gameOfPlaythrough.get(r.playthroughId)
    if (r.deletedAt !== null || gameId === undefined || isStartingPoint(r, input.clockReadings)) continue
    note(gameId, r.takenAt, clockGain(r, input.clockReadings) ?? 0)
  }

  for (const e of input.entries) {
    if (e.deletedAt !== null) continue
    note(e.gameId, e.loggedAt)
  }

  return latest
}

/** Is candidate A ahead of candidate B? Later activity wins; no activity is last; ties → the clock that gained more, then the lower id. */
function isBetter(a: Activity | null, idA: Id, b: Activity | null, idB: Id): boolean {
  if (a === null || b === null) return a === b ? idA < idB : a !== null
  if (a.time !== b.time) return a.time > b.time
  return a.gained === b.gained ? idA < idB : a.gained > b.gained
}
