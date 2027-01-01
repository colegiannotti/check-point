import type { GameDetail, LifecycleStage } from '../../logic'
import { useTapGuard } from '../useTapGuard'

type Props = {
  title: string
  /** What gameDetail() in src/logic allows. */
  moves: GameDetail['moves']
  onMove: (to: LifecycleStage, asks: boolean) => void
  onClose: () => void
  busy: boolean
  error: string | null
}

// Where a game can go from its stage (P4a.2), opened from its page. Display
// only: GameDetailScreen saves.
export function MoveMenu({ title, moves, onMove, onClose, busy, error }: Props) {
  // It opens under my finger, so the second tap of a double tap would land on a button here.
  const guard = useTapGuard()
  return (
    <div className="entry-form">
      <div>
        <h2 className="sheet-title">Move to</h2>
        <p className="sheet-text">{title}</p>
      </div>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="game-menu-moves">
        {moves.map((m) => (
          <button
            key={m.to}
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => {
              if (!guard.isStray()) onMove(m.to, m.asks)
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      <button type="button" className="sheet-link" onClick={onClose}>
        Close
      </button>
    </div>
  )
}
