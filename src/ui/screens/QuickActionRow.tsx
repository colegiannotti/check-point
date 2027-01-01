import { routeHash, type QuickActions, type QuickActionUnavailableReason, type SessionAction } from '../../logic'

type Props = {
  /** What quickActions() in src/logic decided for each button. */
  actions: QuickActions
  /** Start session, End session, Checkpoint or Weekly check-in tapped; HomeScreen does the work. */
  onSession: () => void
  /** True while a session start/end is saving: the button locks so a double tap can't run it twice. */
  busy?: boolean
  /** Why the last start/end failed, if it did. */
  error?: string | null
}

const REASON_TEXT: Record<QuickActionUnavailableReason, string> = {
  noGame: 'Pick a game first',
  noPlaythrough: 'No open playthrough',
}

/** Which button the left one is. */
function sessionFace(session: SessionAction) {
  if (session.kind === 'end') return { label: 'End session', icon: <StopIcon /> }
  if (session.kind === 'weekly' || (session.kind === 'unavailable' && session.style === 'weekly')) {
    return { label: 'Check-in', icon: <CalendarIcon /> }
  }
  const onStop = session.kind === 'checkpoint' || (session.kind === 'unavailable' && session.style === 'onStop')
  return onStop ? { label: 'Checkpoint', icon: <FlagIcon /> } : { label: 'Start session', icon: <PlayIcon /> }
}

// Home's bottom half (SPEC "Home screen detail"; look: docs/design/figma/home.jpg):
// small round Start/End session (or Checkpoint, P2.19, or the weekly check-in, P2.22) on the left, the big purple + New entry in the
// middle, small round Achievements on the right. Each whole column is the tap
// target, label included. Display only.
export function QuickActionRow({ actions, onSession, busy = false, error = null }: Props) {
  const { session, newEntry } = actions
  const face = sessionFace(session)

  return (
    <nav className="quick-actions" aria-label="Quick actions">
      <div className="quick-row">
        <button
          type="button"
          className="quick-action quick-session"
          aria-label={face.label}
          disabled={session.kind === 'unavailable' || busy}
          onClick={onSession}
        >
          <span className="quick-circle">{face.icon}</span>
          <span className="quick-label">{face.label}</span>
          {session.kind === 'unavailable' && <span className="quick-hint">{REASON_TEXT[session.reason]}</span>}
        </button>

        {newEntry.enabled ? (
          <a className="quick-action quick-main" aria-label="New entry" href={routeHash({ screen: 'entry' })}>
            <NewEntryFace />
          </a>
        ) : (
          <button type="button" className="quick-action quick-main" aria-label="New entry" disabled>
            <NewEntryFace hint={REASON_TEXT[newEntry.reason]} />
          </button>
        )}

        <a className="quick-action" aria-label="Achievements" href={routeHash({ screen: 'achievements' })}>
          <span className="quick-circle">
            <TrophyIcon />
          </span>
          <span className="quick-label">Achievements</span>
        </a>
      </div>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </nav>
  )
}

function NewEntryFace({ hint }: { hint?: string }) {
  return (
    <>
      <span className="quick-circle quick-circle-main">
        <PlusIcon />
      </span>
      <span className="quick-label">New entry</span>
      <span className="quick-hint">{hint ?? 'Thought, plan or note'}</span>
    </>
  )
}

// Icons: inline SVG in currentColor, so they follow the button's text color.
const svgProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

function PlayIcon() {
  return (
    <svg {...svgProps} width="20" height="20">
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  )
}

function StopIcon() {
  return (
    <svg {...svgProps} width="20" height="20">
      <rect x="6.5" y="6.5" width="11" height="11" rx="2" />
    </svg>
  )
}

function FlagIcon() {
  return (
    <svg {...svgProps} width="20" height="20">
      <path d="M6 21V4M6 5h11l-2.5 4 2.5 4H6" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg {...svgProps} width="20" height="20">
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 15l2 2 4-4" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg {...svgProps} width="32" height="32" strokeWidth={2.5}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function TrophyIcon() {
  return (
    <svg {...svgProps} width="20" height="20">
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M9 20h6M10 17h4" />
    </svg>
  )
}
