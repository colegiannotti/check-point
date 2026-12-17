// Game lifecycle calls: the lifecycle rules (src/logic/startPlaying.ts)
// applied to the database. Reached as repos.games.startPlaying, next to the
// standard calls. P4a.1 adds finish, drop and resume here.

import { planStartPlaying, type Game, type Id, type Timestamp } from '../logic'
import { DataIntegrityError, RecordNotFoundError } from './errors'
import type { Repo } from './repo'

export interface GameCommands {
  /**
   * "Start playing": the game moves to playing and leaves the up-next queue;
   * a playthrough opens now if none is open, which makes the game current.
   * One transaction. Refused for a finished, dropped or already playing game.
   */
  startPlaying(id: Id): Promise<Game>
}

interface Deps {
  games: Repo<'games'>
  playthroughs: Repo<'playthroughs'>
  now: () => Timestamp
  inTransaction: <R>(fn: () => Promise<R>) => Promise<R>
}

export function createGameCommands({ games, playthroughs, now, inTransaction }: Deps): GameCommands {
  return {
    startPlaying(id) {
      return inTransaction(async () => {
        const game = await games.get(id)
        if (!game) throw new RecordNotFoundError('games', id)
        let plan
        try {
          plan = planStartPlaying(game, await playthroughs.list(), now())
        } catch (error) {
          throw new DataIntegrityError(`games: ${(error as Error).message}`)
        }
        if (plan.newPlaythrough) await playthroughs.create(plan.newPlaythrough)
        return games.update(id, plan.gameChanges)
      })
    },
  }
}
