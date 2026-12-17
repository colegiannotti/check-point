// "Start playing": the lifecycle move Home's empty state offers (P2.4).
// See SPEC.md "Lifecycle" and "Data model" (Playthrough).
//
// The game moves to "playing" and leaves the up-next queue (its position is
// cleared; the other games keep theirs, since only their order matters). If the
// game has no open playthrough (live, not ended), a new one opens now, with no
// platform yet. Opening it is what makes the game current right away: a
// playthrough start counts as activity for the current-game rule.
//
// Allowed from watchlist, backlog and up next. Refused when the game is
// deleted, already playing, finished (queue it in up next to replay) or dropped
// (resuming asks "continue or start over", which comes with P4a.1).
//
// This is the first slice of P4a.1 (lifecycle logic); the rest goes there.

import type { Game, LifecycleStage, Playthrough, Timestamp } from './types'

export interface StartPlayingPlan {
  gameChanges: Pick<Game, 'stage' | 'upNextPosition'>
  /** The playthrough to create, or null when one is already open. */
  newPlaythrough: Omit<Playthrough, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> | null
}

const STARTABLE: ReadonlySet<LifecycleStage> = new Set(['watchlist', 'backlog', 'upNext'])

export function planStartPlaying(game: Game, playthroughs: readonly Playthrough[], now: Timestamp): StartPlayingPlan {
  if (game.deletedAt !== null) throw new Error(`Can't start playing "${game.title}": it was deleted.`)
  if (!STARTABLE.has(game.stage)) {
    throw new Error(`Can't start playing "${game.title}": it is ${game.stage}.`)
  }

  const hasOpen = playthroughs.some((p) => p.gameId === game.id && p.deletedAt === null && p.endedAt === null)
  return {
    gameChanges: { stage: 'playing', upNextPosition: null },
    newPlaythrough: hasOpen
      ? null
      : { gameId: game.id, platform: null, label: '', startedAt: now, endedAt: null, outcome: null },
  }
}
