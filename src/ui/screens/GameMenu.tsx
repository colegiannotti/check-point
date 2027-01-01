import { routeHash, type Game, type LibraryMenu, type LifecycleStage } from '../../logic'
import { useTapGuard } from '../useTapGuard'
import { EntryGameHeader } from './EntryFields'

type Props = {
  game: Game
  /** What libraryMenu() in src/logic offers for this game. */
  menu: LibraryMenu
  onMove: (to: LifecycleStage, asks: boolean) => void
  onEndless: (endless: boolean) => void
  onPin: (pin: boolean) => void
  /** Runs as the Edit link is followed. */
  onEdit: () => void
  onClose: () => void
  busy: boolean
  error: string | null
}

// The menu on a game in the Library (P4a.2). Display only: LibraryScreen saves.
export function GameMenu({ game, menu, onMove, onEndless, onPin, onEdit, onClose, busy, error }: Props) {
  // It opens under my finger, so the second tap of a double tap would land on a button here.
  const guard = useTapGuard()
  const tap = (action: () => void) => () => {
    if (!guard.isStray()) action()
  }
  return (
    <div className="entry-form">
      <EntryGameHeader label={menu.stage} game={{ gameId: game.id, title: game.title, coverArtUrl: game.coverArtUrl }} />
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div role="group" aria-labelledby="game-menu-move">
        <h2 className="dash-label" id="game-menu-move">
          Move to
        </h2>
        <div className="game-menu-moves">
          {menu.moves.map((m) => (
            <button key={m.to} type="button" className="btn-secondary" disabled={busy} onClick={tap(() => onMove(m.to, m.asks))}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={menu.endless}
        className="game-menu-switch"
        disabled={busy}
        onClick={tap(() => onEndless(!menu.endless))}
      >
        <span>
          Endless
          <span className="game-menu-hint">A game with no ending, like Balatro</span>
        </span>
        <span className="switch" aria-hidden="true" />
      </button>
      <div className="entry-actions">
        {menu.pin !== null && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={tap(() => onPin(menu.pin === 'pin'))}>
            {menu.pin === 'pin' ? 'Pin to Home' : 'Unpin from Home'}
          </button>
        )}
        <a
          className="btn-secondary btn-link"
          href={routeHash({ screen: 'editGame', gameId: game.id })}
          onClick={(e) => {
            if (busy || guard.isStray()) e.preventDefault()
            else onEdit()
          }}
        >
          Edit or delete
        </a>
        <button type="button" className="sheet-link" onClick={tap(onClose)}>
          Close
        </button>
      </div>
    </div>
  )
}
