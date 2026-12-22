import { clockFields, formatClock, parseClock, stepClock, type ClockFields } from '../../logic'

type Props = {
  /** Default: the in-game clock. */
  heading?: string
  fields: ClockFields
  onChange: (fields: ClockFields) => void
  /** Line under the heading: where the number comes from. */
  source?: string
  /** Small label next to the heading (e.g. "Estimated"). */
  badge?: string
  /** The last clock reading, to point out a lower one. */
  latestReadingMinutes?: number | null
  /** Empty boxes are fine: no clock time gets saved. */
  optional?: boolean
  /** Say "Optional" next to the heading. */
  showOptional?: boolean
  /** The boxes and buttons were left, so the numbers in them are finished. */
  onLeave?: () => void
}

// The in-game clock's two number boxes with − / +. Shared by the Start and End
// session prompts (ClockForm) and the pop-up that checks a session's end, which
// also uses it for how long I played.
export function ClockCard({
  heading = 'In-game clock',
  fields,
  onChange,
  source,
  badge,
  latestReadingMinutes = null,
  optional = false,
  showOptional = false,
  onLeave,
}: Props) {
  const minutes = parseClock(fields)
  const step = (delta: number) => {
    if (minutes !== null) onChange(clockFields(stepClock(minutes, delta)))
  }
  return (
    <fieldset
      className="clock-card"
      onBlur={(e) => {
        // Moving between the two boxes isn't leaving.
        if (!e.currentTarget.contains(e.relatedTarget)) onLeave?.()
      }}
    >
      <legend className="visually-hidden">{heading}</legend>
      <div className="clock-head">
        <span className="clock-heading" aria-hidden="true">
          {heading}
          {showOptional && <span className="muted"> · Optional</span>}
        </span>
        {badge !== undefined && <span className="clock-badge">{badge}</span>}
      </div>
      {source !== undefined && <p className="clock-source">{source}</p>}

      <div className="clock-row">
        <button type="button" className="clock-step" aria-label="One minute less" disabled={!minutes} onClick={() => step(-1)}>
          <span aria-hidden="true">−</span>
        </button>
        <div className="clock-boxes">
          <ClockBox label="Hours" value={fields.hours} maxLength={5} onChange={(hours) => onChange({ ...fields, hours })} />
          <span className="clock-colon" aria-hidden="true">
            :
          </span>
          <ClockBox label="Minutes" value={fields.minutes} maxLength={2} onChange={(m) => onChange({ ...fields, minutes: m })} />
        </div>
        <button type="button" className="clock-step" aria-label="One minute more" disabled={minutes === null} onClick={() => step(1)}>
          <span aria-hidden="true">+</span>
        </button>
      </div>

      <p className="clock-note" aria-live="polite">
        {clockNote(fields, latestReadingMinutes, optional)}
      </p>
    </fieldset>
  )
}

function clockNote(fields: ClockFields, last: number | null, optional: boolean): string {
  const minutes = parseClock(fields)
  if (minutes === null) {
    if (Number(fields.minutes) > 59) return 'Minutes go from 0 to 59.'
    if (optional && fields.hours === '' && fields.minutes === '') return ''
    return 'Enter the hours and minutes.'
  }
  return last !== null && minutes < last
    ? `Lower than your last clock time (${formatClock(last)}). That's fine if you loaded an older save.`
    : ''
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
