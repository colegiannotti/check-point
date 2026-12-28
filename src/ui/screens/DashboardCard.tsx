import { formatPlaytime, routeHash, type HomeDashboard, type LogEntry } from '../../logic'
import { CoverArt } from './CoverArt'

// The current game's card on Home (top half). Display only: what to show is
// decided by homeDashboard() in src/logic. Rows with no data are left out,
// never shown blank (SPEC: no placeholders).
export function DashboardCard({ dashboard: d }: { dashboard: HomeDashboard }) {
  return (
    <section className="hero-card" aria-label="Current game">
      <CoverArt title={d.title} url={d.coverArtUrl} />
      <div className="hero-body">
        <p className="eyebrow">Now playing</p>
        <h2 className="hero-title">{d.title}</h2>
        <p className="dash-stats">
          <span className="dash-stat-strong">{formatPlaytime(d.totalMinutes)}</span>
          {/* With untimed sessions the count goes on its own line: all three don't fit on one. */}
          <span className="muted" aria-hidden={d.untimedCount === 0}>
            {d.untimedCount === 0 ? '·' : `+ ${d.untimedCount} untimed ${d.untimedCount === 1 ? 'session' : 'sessions'}`}
          </span>
          <span className={d.untimedCount === 0 ? 'muted' : 'muted dash-stat-line'}>
            {d.sessionCount} {d.sessionCount === 1 ? 'session' : 'sessions'}
          </span>
        </p>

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

        {d.nextSessionNote !== null && <EntryRow label="Next time" entry={d.nextSessionNote} note />}
        {d.latestEntry !== null && <EntryRow label="Last entry" entry={d.latestEntry} />}
      </div>
    </section>
  )
}

/** An entry on the card. The whole row is a link to its Edit screen (P2.7). */
function EntryRow({ label, entry, note = false }: { label: string; entry: LogEntry; note?: boolean }) {
  return (
    <a className="dash-row dash-row-link" href={routeHash({ screen: 'editEntry', entryId: entry.id })}>
      <span className="dash-label">
        {label}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </span>
      <span className={note ? 'dash-text dash-note' : 'dash-text'}>{entry.text}</span>
    </a>
  )
}
