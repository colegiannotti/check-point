import { useState } from 'react'
import {
  formatClock,
  formatDayTime,
  formatPlaytime,
  localInputValue,
  parseClock,
  parseReviewEnd,
  type ReviewPrompt,
} from '../../logic'
import { ClockCard } from './ClockCard'
import { EntryGameHeader } from './EntryFields'

const PROBLEMS = {
  missing: 'Enter the date and time you stopped.',
  beforeStart: "That's before the session started.",
  future: "That's in the future.",
}

type Props = {
  prompt: ReviewPrompt
  /** Save the end time, and the clock time if one was entered. */
  onSave: (changes: { endedAt: string; clockMinutes?: number }) => void
  busy: boolean
  error: string | null
}

// Checking a session the app closed by itself (P2.10). Save works right away,
// so accepting the guessed end time is one tap. The clock boxes start empty:
// an estimate would include hours that may not have been played.
export function AutoClosedForm({ prompt, onSave, busy, error }: Props) {
  const [end, setEnd] = useState(() => localInputValue(prompt.endedAt))
  // Refreshed on every change, so "in the future" is right even if this sat open for hours.
  const [now, setNow] = useState(() => new Date().toISOString())
  const [clock, setClock] = useState({ hours: '', minutes: '' })

  const parsed = parseReviewEnd(prompt, end, now)
  const clockMinutes = parseClock(clock)
  const clockEmpty = clock.hours === '' && clock.minutes === ''
  const canSave = 'endedAt' in parsed && (clockEmpty || clockMinutes !== null) && !busy
  const last = prompt.latestReadingMinutes

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) onSave({ endedAt: parsed.endedAt, clockMinutes: clockMinutes ?? undefined })
      }}
    >
      <EntryGameHeader label="Session closed automatically" game={prompt.game} />
      <div>
        <h2 className="sheet-title">When did you stop?</h2>
        <p className="sheet-text">Started {formatDayTime(prompt.startedAt, now)}. The app ended it, so the end time is a guess.</p>
      </div>

      <div className="sheet-field">
        <label htmlFor="session-end">Stopped playing at</label>
        <input
          id="session-end"
          className="sheet-time"
          type="datetime-local"
          value={end}
          onChange={(e) => {
            setEnd(e.target.value)
            setNow(new Date().toISOString())
          }}
        />
        {'endedAt' in parsed ? (
          <p className="clock-source">
            {formatPlaytime(Math.floor((Date.parse(parsed.endedAt) - Date.parse(prompt.startedAt)) / 60_000))} session
          </p>
        ) : (
          <p className="sheet-problem" role="alert">
            {PROBLEMS[parsed.problem]}
          </p>
        )}
      </div>

      <ClockCard
        fields={clock}
        onChange={setClock}
        source={last === null ? 'Leave empty to skip.' : `Last clock time ${formatClock(last)}. Leave empty to skip.`}
        latestReadingMinutes={last}
        optional
      />

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={!canSave}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}
