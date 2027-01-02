import { useState } from 'react'
import { clockTimeAnswer, type ClockTimeChanges, type ClockTimeForm as ClockTimeFields, type ClockTimeInput, type ClockTimeScreen } from '../../logic'
import { useClockWarning } from '../useClockWarning'
import { useTapGuard } from '../useTapGuard'
import { ClockCard } from './ClockCard'
import { EntryGameHeader } from './EntryFields'

type Props = {
  screen: ClockTimeScreen
  input: ClockTimeInput
  /** `confirmed`: I saw why it looks wrong and saved it anyway. */
  onSave: (changes: ClockTimeChanges, confirmed: boolean) => void
  /** Only for a saved one. */
  onDelete?: () => void
  busy: boolean
  error: string | null
}

// The form for adding or changing a clock time (P4a.6). The date is a native
// box, so the iPhone shows its own picker.
export function ClockTimeForm({ screen, input, onSave, onDelete, busy, error }: Props) {
  // `now`: when it was last changed, to tell a moment that's still to come.
  const [{ form, now }, setTyped] = useState(() => ({ form: screen.saved, now: screen.savedAt }))
  const change = (changes: Partial<ClockTimeFields>) => setTyped({ form: { ...form, ...changes }, now: new Date().toISOString() })
  const guard = useTapGuard()
  const answer = clockTimeAnswer(screen, input, form, now)
  // The date counts too: another day gets its own warning.
  const warning = useClockWarning(`${form.clock.hours}:${form.clock.minutes} ${form.when}`, answer.warning)

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (answer.changes === null || busy || guard.isStray()) return
        if (warning.pending) {
          warning.show()
          guard.arm() // Save turns into Save anyway
        } else onSave(answer.changes, warning.shown !== null)
      }}
    >
      <EntryGameHeader label={screen.origin} game={screen.game} />
      <ClockCard
        fields={form.clock}
        source={answer.around ?? undefined}
        warning={warning.shown}
        onChange={(clock) => change({ clock })}
      />
      {screen.freeDate && (
        <label className="clock-when">
          <span>When it said that</span>
          <input type="datetime-local" value={form.when} onChange={(e) => change({ when: e.target.value })} />
        </label>
      )}
      {(answer.problem ?? error) !== null && (
        <p className="form-error" role="alert">
          {answer.problem ?? error}
        </p>
      )}
      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={answer.changes === null || busy}>
          {busy ? 'Saving…' : warning.shown !== null ? 'Save anyway' : 'Save'}
        </button>
        {onDelete && (
          <button
            type="button"
            className="btn-danger"
            disabled={busy}
            onClick={() => {
              if (!guard.isStray()) onDelete()
            }}
          >
            Delete clock time
          </button>
        )}
      </div>
    </form>
  )
}
