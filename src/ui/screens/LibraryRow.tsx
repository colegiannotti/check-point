import type { LibraryRow as Row } from '../../logic'
import { useLongPress } from '../useLongPress'

type Props = {
  row: Row
  onOpen: () => void
  onHold: () => void
}

/** One game in the Library. A tap opens its page, holding it pins it. */
export function LibraryRow({ row, onOpen, onHold }: Props) {
  const press = useLongPress({ onTap: onOpen, onHold })
  return (
    <button type="button" className="library-row" {...press}>
      <span className="entry-game-art">
        {row.coverArtUrl === null ? (
          <span aria-hidden="true">{row.title.trim().charAt(0).toUpperCase()}</span>
        ) : (
          <img src={row.coverArtUrl} alt="" draggable={false} />
        )}
      </span>
      <span className="library-text">
        <span className="library-title">{row.title}</span>
        {row.details !== '' && <span className="library-details">{row.details}</span>}
      </span>
      {row.tag !== null && <span className="library-tag">{row.tag}</span>}
      {row.pinned && <span className="library-tag library-pinned">Pinned</span>}
    </button>
  )
}
