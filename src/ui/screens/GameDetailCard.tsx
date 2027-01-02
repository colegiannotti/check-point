import { formatPlaytime, routeHash, type GameDetail, type LoggingStyle, type PlayHistory } from '../../logic'
import { ChevronIcon } from './ChevronIcon'
import { CoverArt } from './CoverArt'
import { HistoryRows } from './HistoryRows'
import { LOGGING_STYLE_OPTIONS, LOGGING_STYLE_TEXT } from './loggingStyles'
import { EndlessSwitch, Switch } from './Switch'

type Props = {
  /** What gameDetail() in src/logic says. What isn't known is left out. */
  detail: GameDetail
  /** What playHistory() in src/logic says: the last few sessions and clock times. */
  history: PlayHistory
  onStage: () => void
  onEndless: (endless: boolean) => void
  onPin: (pin: boolean) => void
  /** null = same as Settings. */
  onLogging: (choice: LoggingStyle | null) => void
  /** Runs as a link on the page is followed. */
  onLeave: () => void
}

// A game's page (P4a.5). Display only: GameDetailScreen saves.
export function GameDetailCard({ detail: d, history, onStage, onEndless, onPin, onLogging, onLeave }: Props) {
  const played = d.sessionCount > 0 || Math.round(d.totalMinutes) > 0
  return (
    <div className="game-detail">
      <section className="hero-card" aria-label="Game">
        <CoverArt title={d.title} url={d.coverArtUrl} />
        <div className="hero-body">
          <h2 className="hero-title">{d.title}</h2>
          {d.facts !== '' && <p className="muted">{d.facts}</p>}
          <button type="button" className="game-stage" aria-label={`Stage: ${d.stage}. Move it`} aria-haspopup="dialog" onClick={onStage}>
            {d.stage}
            <ChevronIcon />
          </button>

          <div className="dash-row">
            <p className="dash-stats">
              <span className={played ? 'game-playtime' : 'muted'}>{played ? formatPlaytime(d.totalMinutes) : d.hasEnded ? 'Playtime not known' : 'No playtime yet'}</span>
              {d.untimedCount > 0 && (
                <span className="muted">
                  + {d.untimedCount} untimed {d.untimedCount === 1 ? 'session' : 'sessions'}
                </span>
              )}
            </p>
            {d.sessionCount > 0 && (
              <p className="muted">
                {d.sessionCount} {d.sessionCount === 1 ? 'session' : 'sessions'}
              </p>
            )}
            {d.untrackedMinutes !== null && <p className="muted">About {formatPlaytime(d.untrackedMinutes)} not in a session</p>}
            {d.lastPlayed !== null && <p className="muted">Last played {d.lastPlayed}</p>}
          </div>

          {(d.endedOn !== null || d.tier !== null || d.review !== '') && (
            <div className="dash-row">
              {d.endedOn !== null && <p className="muted">Ended {d.endedOn}</p>}
              {d.tier !== null && (
                <p className="muted">
                  Tier <span className="dash-stat-strong">{d.tier}</span>
                </p>
              )}
              {d.review !== '' && <p className="game-review-text">{d.review}</p>}
            </div>
          )}
        </div>
      </section>

      {(history.count > 0 || history.addTo !== null) && (
        <section className="settings-section" aria-label="Sessions and clock times" onClick={onLeave}>
          <div className="history-head">
            <h3 className="settings-heading">Sessions and clock times</h3>
            {history.addTo !== null && (
              <a className="history-add" href={routeHash({ screen: 'addClock', playthroughId: history.addTo })} aria-label="Add a clock time">
                + Add
              </a>
            )}
          </div>
          {history.count === 0 ? <p className="muted">None yet.</p> : <HistoryRows rows={history.recent} />}
          {history.count > history.recent.length && (
            <a className="dash-all" href={routeHash({ screen: 'history', gameId: d.gameId })}>
              See all {history.count}
              <ChevronIcon />
            </a>
          )}
        </section>
      )}

      <section className="settings-section game-options" aria-label="Options">
        <EndlessSwitch on={d.endless} onChange={onEndless} />
        {d.pinned !== null && <Switch label="Pin to Home" hint="Home always shows this game" on={d.pinned} onChange={onPin} />}
        {d.logging !== null && (
          <div>
            <label className="settings-row">
              <span>How I log</span>
              <select
                className="entry-session-select settings-select"
                value={d.logging.choice ?? ''}
                onChange={(e) => onLogging(e.target.value === '' ? null : (e.target.value as LoggingStyle))}
              >
                <option value="">Same as Settings</option>
                {LOGGING_STYLE_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p className="game-menu-hint game-logging-note">
              {d.logging.choice === null
                ? `Settings says: ${LOGGING_STYLE_TEXT[d.logging.setting].label}`
                : LOGGING_STYLE_TEXT[d.logging.choice].note}
            </p>
          </div>
        )}
      </section>

      <a className="btn-secondary btn-link" href={routeHash({ screen: 'editGame', gameId: d.gameId })} onClick={onLeave}>
        Edit or delete
      </a>
    </div>
  )
}
