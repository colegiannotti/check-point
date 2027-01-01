import { formatPlaytime, routeHash, type HomeDashboard, type Id } from '../../logic'
import { useTapGuard } from '../useTapGuard'
import { ChevronIcon } from './ChevronIcon'
import { CoverArt } from './CoverArt'
import { NoteRow } from './NoteRow'

// The current game's card on Home (top half). Display only: what to show is
// decided by homeDashboard() in src/logic. Rows with no data are left out,
// never shown blank (SPEC: no placeholders).
type Props = {
  dashboard: HomeDashboard
  /** Done on the next step. */
  onDone: (noteId: Id) => void
}

export function DashboardCard({ dashboard: d, onDone }: Props) {
  // Done makes its row go away, so the second tap of a double tap would open
  // whatever moved up into its place.
  const guard = useTapGuard(false)
  return (
    <section
      className="hero-card"
      aria-label="Current game"
      onClickCapture={(e) => {
        if (!guard.isStray()) return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <CoverArt title={d.title} url={d.coverArtUrl} />
      <div className="hero-body">
        <p className="eyebrow">Now playing</p>
        <h2 className="hero-title">
          <a className="hero-title-link" href={routeHash({ screen: 'game', gameId: d.gameId })}>
            {d.title}
            <ChevronIcon />
          </a>
        </h2>
        <p className="dash-stats">
          <span className="dash-stat-strong">{formatPlaytime(d.totalMinutes)}</span>
          {d.week !== null && (
            <>
              <span className="muted" aria-hidden="true">
                ·
              </span>
              <span className="muted">
                {formatPlaytime(d.week.minutes)} {d.week.span}
              </span>
            </>
          )}
          {/* With untimed sessions or a week's play, the count goes on its own line: it doesn't all fit on one. */}
          {/* No "0 sessions": a game logged by its clock only never has any (P2.19). */}
          {d.sessionCount > 0 && (
            <>
              {(d.untimedCount > 0 || d.week === null) && (
                <span className="muted" aria-hidden={d.untimedCount === 0}>
                  {d.untimedCount === 0 ? '·' : `+ ${d.untimedCount} untimed ${d.untimedCount === 1 ? 'session' : 'sessions'}`}
                </span>
              )}
              <span className={d.untimedCount === 0 && d.week === null ? 'muted' : 'muted dash-stat-line'}>
                {d.sessionCount} {d.sessionCount === 1 ? 'session' : 'sessions'}
              </span>
            </>
          )}
        </p>

        {d.lastPlayed !== null && <p className="muted">Last played {d.lastPlayed}</p>}

        {d.leftOff !== null && (
          <div className="dash-row dash-left-off">
            <NoteRow id={d.leftOff.id} label={`Where you left off · ${d.leftOff.ago}`} text={d.leftOff.text} highlight />
            <button
              type="button"
              className="dash-done"
              onClick={() => {
                guard.arm()
                if (d.leftOff !== null) onDone(d.leftOff.id)
              }}
            >
              <span className="dash-done-pill">Done</span>
            </button>
          </div>
        )}

        {d.noteCount > 0 && (
          <div className="dash-row">
            <h3 className="dash-heading">Your notes</h3>
            {d.recentNotes.map((n) => (
              <NoteRow key={n.id} id={n.id} label={n.day} text={n.text} />
            ))}
            <a className="dash-all" href={routeHash({ screen: 'notes', gameId: d.gameId })}>
              {d.noteCount === 1 ? 'All notes (1)' : `All ${d.noteCount} notes`}
              <ChevronIcon />
            </a>
          </div>
        )}

        {d.trophyProgressPercent !== null && (
          <div className="dash-row">
            <p className="dash-label">
              Trophies <span className="dash-stat-strong">{d.trophyProgressPercent}%</span>
            </p>
            <div className="dash-bar" aria-hidden="true">
              <div className="dash-bar-fill" style={{ width: `${d.trophyProgressPercent}%` }} />
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
