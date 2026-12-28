import { useRef, useState } from 'react'
import {
  clockFields,
  formatClock,
  formatDayTime,
  formatPlaytime,
  formatTimeOfDay,
  stopClock,
  type StopDraft,
  type StopReady,
} from '../../logic'
import { LAST_WORDS_MS } from '../lastWords'
import { ClockCard } from './ClockCard'

type Props = {
  stop: StopReady
  /** What's typed so far; null = nothing. */
  draft: StopDraft | null
  onChange: (changes: Partial<Pick<StopDraft, 'text' | 'clock' | 'useClockLength'>>) => void
  /** Gets the note as it is once dictation has finished. */
  onDone: (text: string) => void
  /** The impossible clock time that Done has already warned about. */
  warnedMinutes: number | null
  busy: boolean
  error: string | null
}

// The stop screen's form (P2.16). Display and typing only; StopScreen keeps the
// draft and does the saving. Look: the "Stopping" mockup of the UX review.
export function StopForm({ stop, draft, onChange, onDone, warnedMinutes, busy, error }: Props) {
  const textRef = useRef<HTMLTextAreaElement>(null)
  // What's being saved. Shown while busy, because the draft goes first.
  const [saving, setSaving] = useState<StopDraft | null>(null)
  const shown = busy ? (saving ?? draft) : draft
  const fields = shown?.clock ?? { hours: '', minutes: '' }
  const clock = stopClock(stop, fields)
  const warned = clock.impossible && clock.minutes === warnedMinutes
  const timed = formatPlaytime(Math.floor(stop.sessionMinutes))

  return (
    <form
      className="entry-form stop-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || !clock.valid) return
        textRef.current?.blur()
        setTimeout(() => {
          if (textRef.current === null) return // left meanwhile
          setSaving(draft && { ...draft, text: textRef.current.value })
          onDone(textRef.current.value)
        }, LAST_WORDS_MS)
      }}
    >
      <p className="stop-session">
        {stop.game.title} · {timed} · ended{' '}
        {/* The day too, when this was opened long after. */}
        {stop.canUndo ? formatTimeOfDay(stop.endedAt) : formatDayTime(stop.endedAt, stop.endedAt)}
      </p>

      <label className="stop-card">
        <span className="clock-heading">What were you about to do?</span>
        <textarea
          ref={textRef}
          className="stop-text"
          placeholder="So you can pick it up next time"
          value={shown?.text ?? ''}
          readOnly={busy}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </label>

      <ClockCard
        source={stop.estimateMinutes === null ? undefined : `Should be about ${formatClock(stop.estimateMinutes)}.`}
        fields={fields}
        onChange={(next) => onChange({ clock: next })}
        latestReadingMinutes={stop.lastReading?.minutes ?? null}
        optional
        showOptional
      >
        {stop.estimateMinutes !== null && (
          <button
            type="button"
            className="btn-secondary stop-confirm"
            aria-pressed={clock.minutes === stop.estimateMinutes}
            disabled={busy}
            onClick={() => stop.estimateMinutes !== null && onChange({ clock: clockFields(stop.estimateMinutes) })}
          >
            It says {formatClock(stop.estimateMinutes)}
          </button>
        )}
      </ClockCard>

      {clock.shorter !== null && (
        <div className="stop-offer">
          <p aria-live="polite">
            {shown?.useClockLength
              ? `The session will be saved as ${formatPlaytime(clock.shorter.minutes)}.`
              : `The clock moved ${clock.shorter.estimated ? 'about ' : ''}${formatPlaytime(clock.shorter.minutes)}. The timer says ${timed}.`}
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={() => onChange({ useClockLength: !shown?.useClockLength })}
          >
            {shown?.useClockLength ? `Keep ${timed}` : `Use ${formatPlaytime(clock.shorter.minutes)}`}
          </button>
        </div>
      )}

      {warned && stop.lastReading !== null && clock.minutes !== null && (
        <p className="form-error" role="alert">
          That’s {formatPlaytime(clock.minutes - stop.lastReading.minutes)} more than your last clock time (
          {formatClock(stop.lastReading.minutes)}), and less time than that has passed. Is it a typo?
        </p>
      )}
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={busy || !clock.valid}>
          {busy ? 'Saving…' : warned ? 'Save anyway' : 'Done'}
        </button>
      </div>
    </form>
  )
}
