import { formatDayTime, type WaitingSession } from '../../logic'
import { ChevronIcon } from './ChevronIcon'

type Props = {
  /** Sessions put off with Later, newest first. At least one. */
  waiting: WaitingSession[]
  now: string
  onOpen: (sessionId: string) => void
}

// The one row on Home for forgotten sessions put off with Later (P2.17). Opens
// the question about the newest; answering it leaves the row for the next one.
export function ForgottenRow({ waiting, now, onOpen }: Props) {
  const [newest] = waiting
  const several = waiting.length > 1
  return (
    <button type="button" className="unsaved-note forgotten-row" onClick={() => onOpen(newest.sessionId)}>
      <span className="dash-label">
        {several ? `${waiting.length} forgotten sessions` : 'Forgotten session'} · {newest.title}
        <ChevronIcon />
      </span>
      <span>
        {several ? 'Latest started' : 'Started'} {formatDayTime(newest.startedAt, now)}. How long did you play?
      </span>
    </button>
  )
}
