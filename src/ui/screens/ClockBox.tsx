type BoxProps = { label: string; value: string; maxLength: number; onChange: (value: string) => void }

// One number box of an in-game clock.
export function ClockBox({ label, value, maxLength, onChange }: BoxProps) {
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
