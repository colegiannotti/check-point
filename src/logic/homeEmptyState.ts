// Home empty state: what the top half of Home shows when no game is current
// (homeDashboard returned null). See SPEC.md "Home screen detail".
//
// - The top up-next game: live games in stage "upNext", lowest upNextPosition
//   first (compared as numbers, so 2.5 sits between 2 and 3). A game with no
//   position goes after the numbered ones; ties → lower id, so the answer
//   never flips at random.
// - If the queue is empty: "add a game".

import { upNextQueue } from './stages'
import type { Game, Id } from './types'

export type HomeEmptyState =
  | { kind: 'upNext'; gameId: Id; title: string; coverArtUrl: string | null }
  | { kind: 'addGame' }

export function homeEmptyState(games: readonly Game[]): HomeEmptyState {
  const queue = upNextQueue(games)
  const top = queue[0]
  if (top === undefined) return { kind: 'addGame' }
  return { kind: 'upNext', gameId: top.id, title: top.title, coverArtUrl: top.coverArtUrl }
}
