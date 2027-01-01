import { clockNote, EMPTY_CLOCK, formatPlaytime, lastClockText, type ClockFields, type Id, type WeeklyAnswer, type WeeklyDraft } from '../../logic'
import { ClockBox } from './ClockBox'

type Props = {
  answer: WeeklyAnswer
  /** What's typed so far; null = nothing. */
  draft: WeeklyDraft | null
  onChange: (playthroughId: Id, fields: ClockFields) => void
  onNewSave: (playthroughId: Id, isNew: boolean) => void
  onDone: () => void
  /** null = no check-in is due, so there is nothing to skip. */
  onSkip: (() => void) | null
  /** Done has been tapped: say what looks wrong. */
  showWarnings: boolean
  busy: boolean
  error: string | null
}

// The weekly check-in's list (P2.22). Display and typing only; WeeklyScreen
// keeps the draft and does the saving. What the clock gained shows while typing,
// because in a whole week a typo can still look possible.
export function WeeklyForm({ answer, draft, onChange, onNewSave, onDone, onSkip, showWarnings, busy, error }: Props) {
  return (
    <form
      className="entry-form weekly-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy && answer.canSave) onDone()
      }}
    >
      <p className="muted">What does the in-game clock say? Leave a game blank if you didn’t play it.</p>

      <div className="weekly-list">
        {answer.rows.map((row) => {
          const fields = draft?.fields[row.playthroughId] ?? EMPTY_CLOCK
          const change = (part: Partial<ClockFields>) => onChange(row.playthroughId, { ...fields, ...part })
          return (
            <fieldset key={row.playthroughId} className="weekly-game" disabled={busy}>
              <legend className="visually-hidden">{row.title}</legend>
              <div className="weekly-row">
                <div className="weekly-name">
                  <span className="weekly-title" aria-hidden="true">
                    {row.title}
                  </span>
                  <span className="weekly-was">{lastClockText(row)}</span>
                </div>
                <div className="clock-boxes">
                  <ClockBox label="Hours" value={fields.hours} maxLength={5} onChange={(hours) => change({ hours })} />
                  <span className="clock-colon" aria-hidden="true">
                    :
                  </span>
                  <ClockBox label="Minutes" value={fields.minutes} maxLength={2} onChange={(minutes) => change({ minutes })} />
                </div>
              </div>
              <p className="weekly-gain" aria-live="polite">
                {row.gain ?? clockNote(fields, true)}
              </p>
              {row.asksNewSave && (
                <label className="weekly-new">
                  <input
                    type="checkbox"
                    checked={row.newSave}
                    onChange={(e) => onNewSave(row.playthroughId, e.target.checked)}
                  />
                  New save? Count all of it
                </label>
              )}
              {showWarnings && row.warning !== null && (
                <p className="form-error" role="alert">
                  {row.warning}
                </p>
              )}
            </fieldset>
          )
        })}
      </div>

      {answer.totalMinutes !== null && (
        <p className="weekly-total">
          All together <span className="dash-stat-strong">{formatPlaytime(answer.totalMinutes)}</span>
        </p>
      )}

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={busy || !answer.canSave}>
          {busy ? 'Saving…' : showWarnings ? 'Save anyway' : 'Done'}
        </button>
        {onSkip !== null && (
          <button type="button" className="sheet-link" disabled={busy} onClick={onSkip}>
            Skip this week
          </button>
        )}
      </div>
    </form>
  )
}
