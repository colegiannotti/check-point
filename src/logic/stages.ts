// Stage rules: which stage a game can move to, and what each move changes.
// See SPEC.md "Lifecycle rules". Written like a state machine: MOVES is the
// transition table, and the plan functions say what a transition does besides
// changing the stage. They only return the changes; src/data/games.ts writes them.
//
// - Playthroughs: playing opens one, or goes on with the open one. Finishing or
//   dropping closes it. A break, the queue and the backlog leave it open, so
//   the same save goes on later.
// - After a drop the app can't know whether I'll go on with the old save, so
//   playing again needs an answer: 'continue' or 'startOver'.
// - An endless game (Balatro, Rocket League) has no ending: it can't be
//   finished. Its dropped stage reads "Retired", because I can be over a game I
//   loved. That's only a label, so there's no extra stage to keep in step.
// - Stopping (leaving Playing, or ending the game) also ends its running
//   session and removes its pin.

import { isOver, latestRun } from './runs'
import type { Game, Id, LifecycleStage, Playthrough, PlaythroughOutcome, Timestamp } from './types'

/** Where a game can go from each stage, in the order to offer it. */
const MOVES: Record<LifecycleStage, readonly LifecycleStage[]> = {
  watchlist: ['playing', 'upNext', 'backlog'],
  backlog: ['playing', 'upNext', 'watchlist'],
  upNext: ['playing', 'backlog', 'watchlist'],
  playing: ['onBreak', 'finished', 'dropped', 'upNext', 'backlog'],
  onBreak: ['playing', 'finished', 'dropped', 'upNext', 'backlog'],
  finished: ['playing', 'upNext', 'backlog'],
  dropped: ['playing', 'upNext', 'backlog'],
}

const LABELS: Record<LifecycleStage, string> = {
  watchlist: 'Watchlist',
  backlog: 'Backlog',
  upNext: 'Up next',
  playing: 'Playing',
  onBreak: 'On break',
  finished: 'Finished',
  dropped: 'Dropped',
}

/** Whether the game waits for me to start it, or to start it again. */
export const isWaiting = ({ stage }: Pick<Game, 'stage'>): boolean =>
  stage === 'watchlist' || stage === 'backlog' || stage === 'upNext'

/** The stage's name on screen. */
export function stageLabel({ stage, endless }: Pick<Game, 'stage' | 'endless'>): string {
  return endless && stage === 'dropped' ? 'Retired' : LABELS[stage]
}

const runsOf = (game: Game, playthroughs: readonly Playthrough[]) =>
  playthroughs.filter((p) => p.gameId === game.id && p.deletedAt === null)

const openRuns = (game: Game, playthroughs: readonly Playthrough[]) =>
  runsOf(game, playthroughs).filter((p) => !isOver(p))

/** The stages this game can move to now. */
export function stageMoves(game: Game, playthroughs: readonly Playthrough[]): LifecycleStage[] {
  if (game.deletedAt !== null) return []
  const moves = MOVES[game.stage].filter((to) => !(to === 'finished' && game.endless))
  // A game I started and put back can be dropped without playing it again first.
  if (!moves.includes('dropped') && openRuns(game, playthroughs).length > 0 && game.stage !== 'dropped') {
    moves.push('dropped')
  }
  return moves
}

function checkMove(game: Game, playthroughs: readonly Playthrough[], to: LifecycleStage): void {
  if (stageMoves(game, playthroughs).includes(to)) return
  const why =
    game.deletedAt !== null
      ? 'it was deleted'
      : to === 'finished' && game.endless
        ? 'it is endless'
        : `it is in ${stageLabel(game)}`
  throw new Error(`Can't move "${game.title}" to ${stageLabel({ stage: to, endless: game.endless })}: ${why}.`)
}

export type StageChanges = Pick<Game, 'stage' | 'upNextPosition'>

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

/** After a drop: go on with the old save, or begin a new one. */
export type Resume = 'continue' | 'startOver'

export interface PlayPlan {
  gameChanges: StageChanges
  /** The dropped playthrough to open again, or null. */
  reopenId: Id | null
  /** The playthrough to create, or null when one is open or reopened. */
  newPlaythrough: Omit<Playthrough, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> | null
}

/** The playthrough I dropped last, if that's how the latest one ended and none is open. */
function lastDropped(game: Game, playthroughs: readonly Playthrough[]): Playthrough | null {
  const latest = latestRun(game.id, playthroughs)
  return latest?.outcome === 'dropped' ? latest : null
}

/** True when playing this game first has to ask: continue the old save, or start over? */
export function asksToContinue(game: Game, playthroughs: readonly Playthrough[]): boolean {
  return lastDropped(game, playthroughs) !== null
}

/** Playing a game from now. `resume` is the answer to asksToContinue; without a question it's ignored. */
export function planPlay(game: Game, playthroughs: readonly Playthrough[], now: Timestamp, resume?: Resume): PlayPlan {
  checkMove(game, playthroughs, 'playing')
  const old = lastDropped(game, playthroughs)
  if (old !== null && resume === undefined) {
    throw new Error(`"${game.title}" was dropped: continue the old save, or start over?`)
  }
  const reopenId = old !== null && resume === 'continue' ? old.id : null
  const goesOn = reopenId !== null || openRuns(game, playthroughs).length > 0
  return {
    gameChanges: { stage: 'playing', upNextPosition: null },
    reopenId,
    newPlaythrough: goesOn
      ? null
      : { gameId: game.id, platform: game.platform, label: '', startedAt: now, endedAt: null, endedOn: null, outcome: null },
  }
}

// ---------------------------------------------------------------------------
// Finishing and dropping
// ---------------------------------------------------------------------------

export interface EndPlan {
  gameChanges: StageChanges
  endRunIds: Id[]
  runChanges: { endedAt: Timestamp; outcome: PlaythroughOutcome }
  /** Ends the game's running session and removes its pin. */
  stops: true
}

export function planEnd(
  game: Game,
  playthroughs: readonly Playthrough[],
  now: Timestamp,
  outcome: PlaythroughOutcome,
): EndPlan {
  checkMove(game, playthroughs, outcome)
  return {
    gameChanges: { stage: outcome, upNextPosition: null },
    endRunIds: openRuns(game, playthroughs).map((p) => p.id),
    runChanges: { endedAt: now, outcome },
    stops: true,
  }
}

// ---------------------------------------------------------------------------
// Setting aside: a break, the queue, the backlog, the watchlist
// ---------------------------------------------------------------------------

export type ShelfStage = 'onBreak' | 'upNext' | 'backlog' | 'watchlist'

export interface ShelvePlan {
  gameChanges: StageChanges
  /** New places for other queued games. Nearly always empty. */
  queueChanges: QueueChange[]
  /** True when leaving Playing: ends the game's running session and removes its pin. */
  stops: boolean
}

/** Moves a game out of the way without ending it. `games` is needed for the end of the queue. */
export function planShelve(
  game: Game,
  playthroughs: readonly Playthrough[],
  games: readonly Game[],
  to: ShelfStage,
): ShelvePlan {
  checkMove(game, playthroughs, to)
  const queued: Game = { ...game, stage: 'upNext', upNextPosition: null }
  const changes =
    to === 'upNext' ? planPlaceInQueue([...games.filter((g) => g.id !== game.id), queued], game.id, Infinity) : []
  const upNextPosition = changes.find((c) => c.id === game.id)?.upNextPosition ?? null
  return {
    gameChanges: { stage: to, upNextPosition },
    queueChanges: changes.filter((c) => c.id !== game.id),
    stops: game.stage === 'playing',
  }
}

// ---------------------------------------------------------------------------
// The up-next queue
// ---------------------------------------------------------------------------

export interface QueueChange {
  id: Id
  upNextPosition: number
}

/** The queue, first game first: lower position first, no position last, ties → lower id. */
export function upNextQueue(games: readonly Game[]): Game[] {
  return games.filter((g) => g.deletedAt === null && g.stage === 'upNext').sort(byQueueOrder)
}

function byQueueOrder(a: Game, b: Game): number {
  const pa = a.upNextPosition ?? Infinity
  const pb = b.upNextPosition ?? Infinity
  if (pa !== pb) return pa < pb ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * Puts a queued game at `index` (0 = first; past either end = that end).
 * Normally only that game changes: it gets a number between its new neighbors.
 * When there is none (equal or missing positions), the whole queue is numbered 1, 2, 3…
 */
export function planPlaceInQueue(games: readonly Game[], id: Id, index: number): QueueChange[] {
  const queue = upNextQueue(games)
  const moved = queue.find((g) => g.id === id)
  if (!moved) throw new Error(`Game ${id} isn't up next.`)
  const rest = queue.filter((g) => g.id !== id)
  const at = Math.min(Math.max(index, 0), rest.length)

  const between = positionBetween(rest[at - 1], rest[at])
  if (between !== null) return [{ id, upNextPosition: between }]
  return rest.toSpliced(at, 0, moved).map((g, i) => ({ id: g.id, upNextPosition: i + 1 }))
}

/** A position strictly between two neighbors (undefined = none on that side), or null if there isn't one. */
function positionBetween(before: Game | undefined, after: Game | undefined): number | null {
  const low = before ? before.upNextPosition : undefined
  const high = after ? after.upNextPosition : undefined
  if (low === null || high === null) return null
  if (low === undefined) return high === undefined ? 1 : high - 1
  if (high === undefined) return low + 1
  const middle = (low + high) / 2
  return low < middle && middle < high ? middle : null
}
