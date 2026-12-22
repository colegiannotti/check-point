import type { StartSessionReady } from '../../logic'
import { ClockForm } from './ClockForm'

type Props = {
  prompt: StartSessionReady
  /** Start the session with this clock reading (whole minutes). */
  onStart: (clockMinutes: number) => void
  busy?: boolean
  error?: string | null
}

// The start-of-session clock prompt (P2.8). StartSessionScreen does the saving.
export function StartSessionForm({ prompt, onStart, busy = false, error = null }: Props) {
  return (
    <ClockForm
      game={prompt.game}
      gameLabel="Ready to play"
      estimate={prompt}
      submitLabel="Start session"
      busyLabel="Starting…"
      onSubmit={onStart}
      busy={busy}
      error={error}
    />
  )
}
