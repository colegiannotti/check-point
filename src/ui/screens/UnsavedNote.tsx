import { routeHash } from '../../logic'

type Props = {
  /** What waitingNote() in src/logic found. No title when its game was deleted. */
  note: { title: string | null; text: string }
}

// The line on Home while a new note is typed but not saved (P2.15). Opens it.
export function UnsavedNote({ note }: Props) {
  return (
    <a className="unsaved-note" href={routeHash({ screen: 'entry' })}>
      <span className="dash-label">
        Unsaved note{note.title !== null && ` · ${note.title}`}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </span>
      <span className="unsaved-note-text">{note.text}</span>
    </a>
  )
}
