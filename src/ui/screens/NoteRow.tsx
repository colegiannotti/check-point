import { routeHash, type Id } from '../../logic'
import { ChevronIcon } from './ChevronIcon'

type Props = {
  id: Id
  /** The small line above the text: its day, and more in the full list. */
  label: string
  text: string
  /** The next step, with the accent line beside it. */
  highlight?: boolean
}

/** A saved note. The whole row is a link to its Edit screen (P2.7). */
export function NoteRow({ id, label, text, highlight = false }: Props) {
  return (
    <a className="note-row" href={routeHash({ screen: 'editEntry', entryId: id })}>
      <span className="dash-label">
        {label}
        <ChevronIcon />
      </span>
      <span className={highlight ? 'dash-text dash-note' : 'dash-text'}>{text}</span>
    </a>
  )
}
