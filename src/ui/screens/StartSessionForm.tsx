import { useState } from 'react'
import { clockFields, formatClock, formatPlaytime, parseClock, stepClock, type StartSessionReady } from '../../logic'
import { EntryGameHeader } from './EntryFields'

type Props = {
  prompt: StartSessionReady
  /** Start the session with this clock reading (whole minutes), or null = skipped. */
  onStart: (clockMinutes: number | null) => void
  /** True while the start is saving: both start buttons lock so a double tap can't start twice. */
  busy?: boolean
  error?: string | null
}

// The start-of-session clock prompt (P2.8). Display and typing only;
// StartSessionScreen does the saving. Look: docs/design/figma/start-session.jpg,
// minus the recent sessions list and the "About estimates" box.
export function StartSessionForm({ prompt, onStart, busy = false, error = null }: Props) {
  const [fields, setFields] = useState(() => clockFields(prompt.estimateMinutes))
  const minutes = parseClock(fields)
  const step = (delta: number) => {
    if (minutes !== null) setFields(clockFields(stepClock(minutes, delta)))
  }
  const last = prompt.latestReadingMinutes
  const isEstimate = minutes === prompt.estimateMinutes && prompt.estimateMinutes > 0

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (minutes !== null && !busy) onStart(minutes)
      }}
    >
      <EntryGameHeader label="Ready to play" game={prompt.game} />

      <fieldset className="clock-card">
        <legend className="visually-hidden">In-game clock</legend>
        <div className="clock-head">
          <span className="clock-heading" aria-hidden="true">
            In-game clock
          </span>
          {isEstimate && <span className="clock-badge">Estimated</span>}
        </div>
        <p className="clock-source">{estimateSource(prompt)}</p>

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
              : 'Enter the hours and minutes, or skip.'
            : last !== null && minutes < last
              ? `Lower than your last reading (${formatClock(last)}). That's fine if you loaded an older save.`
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
          {busy ? 'Starting…' : 'Start session'}
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => onStart(null)}>
          Skip the reading and start
        </button>
      </div>
    </form>
  )
}

/** Names the estimate, so the line stays true after the boxes are edited. */
function estimateSource({ estimateMinutes, latestReadingMinutes: last, minutesSinceLatestReading }: StartSessionReady): string {
  const estimate = `Estimate ${formatClock(estimateMinutes)}`
  const since = Math.round(minutesSinceLatestReading)
  if (last === null) {
    return since === 0
      ? 'Nothing recorded yet. Enter what the game shows, or skip.'
      : `${estimate}: your recorded sessions, no reading yet.`
  }
  return since === 0
    ? `${estimate}: your last reading.`
    : `${estimate}: last reading ${formatClock(last)} + ${formatPlaytime(since)} of sessions since.`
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
