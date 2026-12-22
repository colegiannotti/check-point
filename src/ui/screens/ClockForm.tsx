import { useState } from 'react'
import { clockFields, formatClock, formatPlaytime, parseClock, stepClock, type ClockEstimate, type EntryScreenGame } from '../../logic'
import { EntryGameHeader } from './EntryFields'

type Props = {
  game: EntryScreenGame
  /** Small line above the game's title. */
  gameLabel: string
  /** Line between the game and the clock (End session: when it ends). */
  detail?: string
  estimate: ClockEstimate
  /** The button, and what it says while saving. */
  submitLabel: string
  busyLabel: string
  /** Save with this clock reading (whole minutes). */
  onSubmit: (clockMinutes: number) => void
  /** True while saving: the button locks so a double tap can't save twice. */
  busy: boolean
  error: string | null
}

// The in-game clock prompt that Start session (P2.8) and End session (P2.9)
// share. Display and typing only; the screens do the saving. Look:
// docs/design/figma/start-session.jpg, minus Skip (hold the button on Home
// instead), the recent sessions list and the "About estimates" box.
export function ClockForm({ game, gameLabel, detail, estimate, submitLabel, busyLabel, onSubmit, busy, error }: Props) {
  const [fields, setFields] = useState(() => clockFields(estimate.estimateMinutes))
  const minutes = parseClock(fields)
  const step = (delta: number) => {
    if (minutes !== null) setFields(clockFields(stepClock(minutes, delta)))
  }
  const last = estimate.latestReadingMinutes
  const isEstimate = minutes === estimate.estimateMinutes && estimate.estimateMinutes > 0

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (minutes !== null && !busy) onSubmit(minutes)
      }}
    >
      <EntryGameHeader label={gameLabel} game={game} />
      {detail !== undefined && <p className="clock-detail">{detail}</p>}

      <fieldset className="clock-card">
        <legend className="visually-hidden">In-game clock</legend>
        <div className="clock-head">
          <span className="clock-heading" aria-hidden="true">
            In-game clock
          </span>
          {isEstimate && <span className="clock-badge">Estimated</span>}
        </div>
        <p className="clock-source">{estimateSource(estimate)}</p>

        <div className="clock-row">
          <button type="button" className="clock-step" aria-label="One minute less" disabled={!minutes} onClick={() => step(-1)}>
            <span aria-hidden="true">−</span>
          </button>
          <div className="clock-boxes">
            <ClockBox label="Hours" value={fields.hours} maxLength={5} onChange={(hours) => setFields({ ...fields, hours })} />
            <span className="clock-colon" aria-hidden="true">
              :
            </span>
            <ClockBox label="Minutes" value={fields.minutes} maxLength={2} onChange={(m) => setFields({ ...fields, minutes: m })} />
          </div>
          <button type="button" className="clock-step" aria-label="One minute more" disabled={minutes === null} onClick={() => step(1)}>
            <span aria-hidden="true">+</span>
          </button>
        </div>

        <p className="clock-note" aria-live="polite">
          {minutes === null
            ? Number(fields.minutes) > 59
              ? 'Minutes go from 0 to 59.'
              : 'Enter the hours and minutes.'
            : last !== null && minutes < last
              ? `Lower than your last clock time (${formatClock(last)}). That's fine if you loaded an older save.`
              : ''}
        </p>
      </fieldset>

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={minutes === null || busy}>
          {busy ? busyLabel : submitLabel}
        </button>
      </div>
    </form>
  )
}

/** Names the estimate, so the line stays true after the boxes are edited. */
function estimateSource({ estimateMinutes, latestReadingMinutes: last, minutesSinceLatestReading }: ClockEstimate): string {
  const estimate = `Estimate ${formatClock(estimateMinutes)}`
  const since = Math.round(minutesSinceLatestReading)
  if (last === null) {
    return since === 0
      ? 'Nothing recorded yet. Enter what the game shows.'
      : `${estimate}: your recorded sessions, no clock time yet.`
  }
  return since === 0
    ? `${estimate}: your last clock time.`
    : `${estimate}: last clock time ${formatClock(last)} + ${formatPlaytime(since)} of sessions since.`
}

type BoxProps = { label: string; value: string; maxLength: number; onChange: (value: string) => void }

function ClockBox({ label, value, maxLength, onChange }: BoxProps) {
  return (
    <label className="clock-box">
      <input
        className="clock-input"
        aria-label={label}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={maxLength}
        value={value}
        // Select it all, so typing replaces the old number instead of adding to it.
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="clock-unit" aria-hidden="true">
        {label}
      </span>
    </label>
  )
}
