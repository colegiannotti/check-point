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
// stop screen left without Done (P2.16). Opens it.
export function UnsavedNote({ label, title, text, href }: Props) {
  return (
    <a className="unsaved-note" href={href}>
      <span className="dash-label">
        {label}
        {title !== null && ` · ${title}`}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </span>
      <span className="unsaved-note-text">{text}</span>
    </a>
  )
}
