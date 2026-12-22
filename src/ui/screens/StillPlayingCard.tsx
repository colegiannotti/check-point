import { formatPlaytime, formatTimeOfDay, type StillPlayingPrompt } from '../../logic'
import { EntryGameHeader } from './EntryFields'

type Props = {
  prompt: StillPlayingPrompt
  onYes: () => void
  onNo: () => void
  busy: boolean
  error: string | null
}

// "Are you still playing?" (P2.10). SessionWatch does the saving.
export function StillPlayingCard({ prompt, onYes, onNo, busy, error }: Props) {
  return (
    <div className="entry-form">
      <EntryGameHeader label={`${formatPlaytime(Math.floor(prompt.sessionMinutes))} session`} game={prompt.game} />
      <div>
        <h2 className="sheet-title">Are you still playing?</h2>
        <p className="sheet-text">With no answer, the session ends at {formatTimeOfDay(prompt.closesAt)}.</p>
      </div>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="button" className="btn-primary clock-start" disabled={busy} onClick={onYes}>
          Yes, still playing
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={onNo}>
          No, I stopped
        </button>
      </div>
    </div>
  )
}
