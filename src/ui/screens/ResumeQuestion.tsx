import type { Resume } from '../../logic'
import { useTapGuard } from '../useTapGuard'

type Props = {
  title: string
  onAnswer: (resume: Resume) => void
  onCancel: () => void
  busy: boolean
  error: string | null
}

// Before playing a dropped game again (P4a.2): the app can't know which save
// I'll load. Asked from the Library's menu and from Home's Start playing.
export function ResumeQuestion({ title, onAnswer, onCancel, busy, error }: Props) {
  const guard = useTapGuard()
  const answer = (resume: Resume) => {
    if (!guard.isStray()) onAnswer(resume)
  }
  return (
    <div className="entry-form">
      <div>
        <h2 className="sheet-title">Continue your old save?</h2>
        <p className="sheet-text">You dropped {title} before. A new save starts its playtime at zero and keeps the old one as history.</p>
      </div>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="button" className="btn-primary clock-start" disabled={busy} onClick={() => answer('continue')}>
          Continue
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => answer('startOver')}>
          Start over
        </button>
        <button type="button" className="sheet-link" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}
