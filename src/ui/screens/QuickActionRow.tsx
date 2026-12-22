import { routeHash, type QuickActions, type QuickActionUnavailableReason } from '../../logic'
import { useLongPress } from '../useLongPress'

type Props = {
  /** What quickActions() in src/logic decided for each button. */
  actions: QuickActions
  /** Start or End session tapped; HomeScreen does the work. */
  onSession: () => void
  /** Start session held: start right away, without the clock prompt. */
  onQuickStart?: () => void
  /** End session held: end right away, without the clock prompt. */
  onQuickEnd?: () => void
  /** True while a session start/end is saving: the button locks so a double tap can't run it twice. */
  busy?: boolean
  /** Why the last start/end failed, if it did. */
  error?: string | null
}

const REASON_TEXT: Record<QuickActionUnavailableReason, string> = {
  noGame: 'Pick a game first',
  noPlaythrough: 'No open playthrough',
}

// Home's bottom half (SPEC "Home screen detail"; look: docs/design/figma/home.jpg):
// small round Start/End session on the left, the big purple + New entry in the
// middle, small round Achievements on the right. Each whole column is the tap
// target, label included. Display only.
export function QuickActionRow({ actions, onSession, onQuickStart, onQuickEnd, busy = false, error = null }: Props) {
  const { session, newEntry } = actions
  const sessionLabel = session.kind === 'end' ? 'End session' : 'Start session'
  const onHold = session.kind === 'start' ? onQuickStart : session.kind === 'end' ? onQuickEnd : undefined
  const press = useLongPress({ onTap: onSession, onHold })

  return (
    <nav className="quick-actions" aria-label="Quick actions">
      <div className="quick-row">
        <button
          type="button"
          className="quick-action quick-session"
          aria-label={sessionLabel}
          disabled={session.kind === 'unavailable' || busy}
          {...press}
        >
          <span className="quick-circle">{session.kind === 'end' ? <StopIcon /> : <PlayIcon />}</span>
          <span className="quick-label">{sessionLabel}</span>
          {session.kind === 'unavailable' && <span className="quick-hint">{REASON_TEXT[session.reason]}</span>}
          {onHold && <span className="quick-hint">{session.kind === 'end' ? 'Hold to quick end' : 'Hold to quick start'}</span>}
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
