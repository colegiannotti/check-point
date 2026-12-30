import type { Ref } from 'react'

type Props = {
  ref: Ref<HTMLTextAreaElement>
  value: string
  readOnly: boolean
  onChange: (text: string) => void
}

// "What were you about to do?": the next-session note on the stop screen
// (P2.16) and the Checkpoint screen (P2.19).
export function NextStepCard({ ref, value, readOnly, onChange }: Props) {
  return (
    <label className="stop-card">
      <span className="clock-heading">What were you about to do?</span>
      <textarea
        ref={ref}
        className="stop-text"
        placeholder="So you can pick it up next time"
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
