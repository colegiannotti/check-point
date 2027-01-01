import { getAppData } from '../data'
import type { Id } from '../logic'
import { useUndoToast } from './useToast'

/** Pins a game to Home, or unpins (null), and offers Undo. Holding a game in the Library and the switch on its page both use it. */
export function usePin() {
  const { repos } = getAppData()
  const showUndo = useUndoToast()
  return async (gameId: Id | null) => {
    const { pinnedGameId: before } = await repos.settings.get()
    await repos.settings.update({ pinnedGameId: gameId })
    showUndo(gameId === null ? 'Unpinned' : 'Pinned to Home', () => repos.settings.update({ pinnedGameId: before }))
  }
}
