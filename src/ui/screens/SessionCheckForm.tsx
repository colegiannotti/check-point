import { useState } from 'react'
import {
  clockDoubtText,
  formatClock,
  formatDayTime,
  formatPlaytime,
  formatTimeOfDay,
  parseClock,
  playedFromClock,
  playedFromLength,
  type ClockFields,
  type NeedsLength,
  type ReviewPrompt,
} from '../../logic'
import { useClockWarning } from '../useClockWarning'
import { useTapGuard } from '../useTapGuard'
import { ClockCard } from './ClockCard'
import { EntryGameHeader } from './EntryFields'

const EMPTY: ClockFields = { hours: '', minutes: '' }
const isEmpty = (f: ClockFields) => f.hours.trim() === '' && f.minutes.trim() === ''
const isoNow = () => new Date().toISOString()

/** Line on the length card: why it's asking. */
const WHY_LENGTH: Record<NeedsLength | 'playedOn', string> = {
  playedOn: 'You’ve played since, so the clock can’t tell. A rough guess is fine.',
  noStart: 'A rough guess is fine.',
  lower: 'The clock is lower than when you started.',
  tooLong: 'The clock gained more time than has passed.',
}

type Props = {
  prompt: ReviewPrompt
  /** I just answered No to "Are you still playing?", rather than finding this later. */
  justStopped: boolean
  /** Save the end time (none = keep the one it has), and the clock time if one was given. */
  onSave: (changes: { endedAt?: string; clockMinutes?: number; clockConfirmed?: boolean }) => void
  /** Keep the session with its length unknown, and the clock time if one was given. */
  onUntimed: (clock?: { clockMinutes: number; clockConfirmed: boolean }) => void
  onLater: () => void
  busy: boolean
  error: string | null
}

// Checking when a session ended (P2.10). It asks for the in-game clock, which
// can be looked up, and works out the end time; or how long I played, when the
// clock can't tell or isn't at hand. The boxes start empty: an estimate would
// include hours that may not have been played. Not sure keeps the session
// without a length, and Later moves the question to a row on Home (P2.17).
// Only Save uses what's typed; the other buttons are answers of their own.
export function SessionCheckForm({ prompt, justStopped, onSave, onUntimed, onLater, busy, error }: Props) {
  const start = prompt.clockAtStart
  const [clock, setClock] = useState(EMPTY)
  const [length, setLength] = useState(EMPTY)
  // The clock boxes were left. Until then a half-typed "1" of "10" isn't "lower than at the start".
  const [clockDone, setClockDone] = useState(false)
  const [lengthOnly, setLengthOnly] = useState(false)
  // Refreshed on every change, so this can sit open for hours.
  const [now, setNow] = useState(isoNow)

  // Tapping Save leaves the clock boxes first, which can bring up the length
  // question or a warning. That tap must not also answer it.
  const guard = useTapGuard(false)

  const clockMinutes = parseClock(clock)
  const lengthMinutes = parseClock(length)
  const warning = useClockWarning(clockMinutes, clockMinutes === null ? null : clockDoubtText(prompt.clockCheck, clockMinutes))
  const clockConfirmed = warning.shown !== null
  const clockOk = isEmpty(clock) || clockMinutes !== null

  const fromClock = clockMinutes === null ? null : playedFromClock(prompt, clockMinutes, now)
  const needsLength = fromClock !== null && 'needsLength' in fromClock ? fromClock.needsLength : null
  const askLength = start === null || !prompt.clockTells || lengthOnly || (needsLength !== null && clockDone)
  const fromLength = lengthMinutes === null ? null : playedFromLength(prompt, lengthMinutes, now)
  const played = askLength ? fromLength : fromClock !== null && 'endedAt' in fromClock ? fromClock : null
  const about = !askLength && start?.estimated === true

  // With an unfinished "lower" clock, Save asks the follow-up instead of saving.
  // Asked for the length too, but only the clock is filled in: that alone still makes the total right.
  const clockOnly = askLength && clockMinutes !== null && isEmpty(length)
  const canSave = clockOk && !busy && (played !== null || clockOnly || (needsLength !== null && !askLength))

  function switchQuestion() {
    setLengthOnly(!lengthOnly)
    setClock(EMPTY)
    setLength(EMPTY)
    setClockDone(false)
  }

  const lengthCard = askLength && (
    <ClockCard
      key="length"
      heading="How long did you play?"
      source={WHY_LENGTH[prompt.clockTells ? (needsLength ?? 'noStart') : 'playedOn']}
      fields={length}
      onChange={(fields) => {
        setLength(fields)
        setNow(isoNow())
      }}
      optional
    />
  )
  const clockCard = prompt.clockTells && !lengthOnly && (
    <ClockCard
      key="clock"
      source={start === null ? undefined : `${start.estimated ? 'About ' : ''}${formatClock(start.minutes)} when you started.`}
      fields={clock}
      warning={warning.shown}
      onChange={(fields) => {
        setClock(fields)
        setNow(isoNow())
        if (!askLength) setClockDone(false)
      }}
      onLeave={() => {
        if (warning.pending || (!askLength && needsLength !== null)) guard.arm()
        if (warning.pending) warning.show()
        setClockDone(true)
      }}
      optional
      showOptional={start === null}
    />
  )

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSave || guard.isStray()) return
        if (warning.pending) {
          guard.arm()
          warning.show()
          setClockDone(true)
        } else if (clockOnly) {
          onUntimed({ clockMinutes, clockConfirmed })
        } else if (played === null) {
          guard.arm()
          setClockDone(true)
        } else onSave({ endedAt: played.endedAt, clockMinutes: clockMinutes ?? undefined, clockConfirmed })
      }}
    >
      <EntryGameHeader label={justStopped ? 'Session ended' : 'Forgotten session'} game={prompt.game} />
      <p className="sheet-text">Started {formatDayTime(prompt.startedAt, now)}.</p>

      {start === null ? [lengthCard, clockCard] : [clockCard, lengthCard]}

      {played !== null && (
        <p className="sheet-result" aria-live="polite">
          You played {about && 'about '}
          {formatPlaytime(played.playedMinutes)}, until {formatTimeOfDay(played.endedAt)}.
        </p>
      )}
      {clockOnly && (
        <p className="sheet-result" aria-live="polite">
          Saves the clock time. This session’s length stays unknown.
        </p>
      )}
      {askLength && lengthMinutes !== null && fromLength === null && (
        <p className="sheet-problem" role="alert">
          That’s longer than the time since you started.
        </p>
      )}
      {start !== null && prompt.clockTells && needsLength === null && (
        <button type="button" className="sheet-link" onClick={switchQuestion}>
          {lengthOnly ? 'Use the in-game clock' : 'Enter how long I played'}
        </button>
      )}

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={!canSave}>
          {busy ? 'Saving…' : clockConfirmed ? 'Save anyway' : 'Save'}
        </button>
        {justStopped && (
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => onSave({})}
          >
            I just stopped
          </button>
        )}
        <div className="sheet-choices">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => onUntimed()}
          >
            Not sure
          </button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={onLater}>
            Later
          </button>
        </div>
      </div>
    </form>
  )
}
