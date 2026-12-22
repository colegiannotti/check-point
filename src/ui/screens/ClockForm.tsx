import { useState } from 'react'
import { clockFields, formatClock, formatPlaytime, parseClock, type ClockEstimate, type EntryScreenGame } from '../../logic'
import { ClockCard } from './ClockCard'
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
  /** Adds a Skip button, for when saving no clock time is a choice here. */
  onSkip?: () => void
  /** True while saving: the button locks so a double tap can't save twice. */
  busy: boolean
  error: string | null
}

// The in-game clock prompt that Start session (P2.8) and End session (P2.9)
// share. Display and typing only; the screens do the saving. Look:
// docs/design/figma/start-session.jpg, minus Skip (hold the button on Home
// instead), the recent sessions list and the "About estimates" box.
export function ClockForm({ game, gameLabel, detail, estimate, submitLabel, busyLabel, onSubmit, onSkip, busy, error }: Props) {
  const [fields, setFields] = useState(() => clockFields(estimate.estimateMinutes))
  const minutes = parseClock(fields)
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

      <ClockCard
        fields={fields}
        onChange={setFields}
        source={estimateSource(estimate)}
        badge={isEstimate ? 'Estimated' : undefined}
        latestReadingMinutes={estimate.latestReadingMinutes}
      />

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={minutes === null || busy}>
          {busy ? busyLabel : submitLabel}
        </button>
        {onSkip !== undefined && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={onSkip}>
            Skip
          </button>
        )}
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
