import { ChevronIcon } from './ChevronIcon'

type Props = {
  /** What it is, e.g. "Unsaved note". */
  label: string
  /** null when its game was deleted. */
  title: string | null
  text: string
  /** The screen that opens it again. */
  href: string
}

// The line on Home while something typed isn't saved (P2.15): a new note, or a
// stop screen (P2.16) or Checkpoint screen (P2.19) left without Done. Opens it.
export function UnsavedNote({ label, title, text, href }: Props) {
  return (
    <a className="unsaved-note" href={href}>
      <span className="dash-label">
        {label}
        {title !== null && ` · ${title}`}
        <ChevronIcon />
      </span>
      <span className="unsaved-note-text">{text}</span>
    </a>
  )
}
