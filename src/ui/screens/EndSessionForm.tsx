import { formatPlaytime, formatTimeOfDay, type EndSessionReady } from '../../logic'
import { ClockForm } from './ClockForm'

type Props = {
  prompt: EndSessionReady
  /** End the session with this clock reading (whole minutes). */
  onEnd: (clockMinutes: number) => void
  busy?: boolean
  error?: string | null
}

// The end-of-session clock prompt (P2.9). EndSessionScreen does the saving.
export function EndSessionForm({ prompt, onEnd, busy = false, error = null }: Props) {
  const length = formatPlaytime(Math.floor(prompt.sessionMinutes))
  return (
    <ClockForm
      game={prompt.game}
      gameLabel="Done playing"
      detail={`Ends at ${formatTimeOfDay(prompt.endsAt)} · ${length} session`}
      estimate={prompt}
      submitLabel="End session"
      busyLabel="Ending…"
      onSubmit={onEnd}
      busy={busy}
      error={error}
    />
  )
}
