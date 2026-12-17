import { formatPlaytime, type HomeDashboard } from '../../logic'

// The current game's card on Home (top half). Display only: what to show is
// decided by homeDashboard() in src/logic. Rows with no data are left out,
// never shown blank (SPEC: no placeholders).
export function DashboardCard({ dashboard: d }: { dashboard: HomeDashboard }) {
  return (
    <section className="hero-card" aria-label="Current game">
      <div className="hero-art">
        {d.coverArtUrl === null ? (
          <span className="hero-art-letter" aria-hidden="true">
            {d.title.trim().charAt(0).toUpperCase()}
          </span>
        ) : (
          <img className="hero-art-img" src={d.coverArtUrl} alt={`${d.title} cover art`} />
        )}
      </div>
      <div className="hero-body">
        <p className="eyebrow">Now playing</p>
        <h2 className="hero-title">{d.title}</h2>
        <p className="dash-stats">
          <span className="dash-stat-strong">{formatPlaytime(d.totalMinutes)}</span>
          <span className="muted" aria-hidden="true">·</span>
          <span className="muted">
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

        {d.nextSessionNote !== null && (
          <div className="dash-row">
            <p className="dash-label">Next time</p>
            <p className="dash-text dash-note">{d.nextSessionNote.text}</p>
          </div>
        )}

        {d.latestEntry !== null && (
          <div className="dash-row">
            <p className="dash-label">Last entry</p>
            <p className="dash-text">{d.latestEntry.text}</p>
          </div>
        )}
      </div>
    </section>
  )
}
