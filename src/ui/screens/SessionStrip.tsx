import { formatClock, formatPlaytime, type LiveSession } from '../../logic'

// "Session live" on Home while a session is open (P2.9). Display only; Home
// passes a new count each minute. It names the game only when that isn't the
// one on the card above.
export function SessionStrip({ live }: { live: LiveSession }) {
  return (
    <section className="session-strip" aria-label="Session in progress">
      <span className="session-strip-dot" aria-hidden="true" />
      <span className="session-strip-label">Session live</span>
      <span className="session-strip-game">{live.otherGameTitle}</span>
      <span className="session-strip-time">{formatPlaytime(live.elapsedMinutes)}</span>
      {live.estimateMinutes !== null && (
        <span className="session-strip-clock">In-game ~{formatClock(live.estimateMinutes)}</span>
      )}
    </section>
  )
}
