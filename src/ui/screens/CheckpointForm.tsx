import { useRef, useState } from 'react'
import { EMPTY_CLOCK, formatClock, type CheckpointDraft, type CheckpointDraftChange, type CheckpointReady } from '../../logic'
import { LAST_WORDS_MS } from '../lastWords'
import { ClockCard } from './ClockCard'
import { NextStepCard } from './NextStepCard'

type Props = {
  ready: CheckpointReady
  /** What's typed so far; null = nothing. */
  draft: CheckpointDraft | null
  onChange: (change: CheckpointDraftChange) => void
  /** Gets the note as it is once dictation has finished. */
  onDone: (text: string) => void
  canSave: boolean
  /** What Done has said looks wrong about the number. */
  warning: string | null
  busy: boolean
  error: string | null
}

// The Checkpoint screen's form (P2.19). Display and typing only;
// CheckpointScreen keeps the draft and does the saving. Laid out like StopForm.
export function CheckpointForm({ ready, draft, onChange, onDone, canSave, warning, busy, error }: Props) {
  const textRef = useRef<HTMLTextAreaElement>(null)
  // What's being saved. Shown while busy, because the draft goes first.
  const [saving, setSaving] = useState<CheckpointDraft | null>(null)
  const shown = busy ? (saving ?? draft) : draft
  const asks = shown?.asks ?? ready.asksFirst
  const forClock = asks === 'clock'
  const last = ready.lastClockMinutes

  return (
    <form
      className="entry-form stop-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || !canSave) return
        textRef.current?.blur()
        setTimeout(() => {
          if (textRef.current === null) return // left meanwhile
          setSaving(draft && { ...draft, text: textRef.current.value })
          onDone(textRef.current.value)
        }, LAST_WORDS_MS)
      }}
    >
      <p className="stop-session">{ready.game.title}</p>

      <NextStepCard ref={textRef} value={shown?.text ?? ''} readOnly={busy} onChange={(text) => onChange({ text })} />

      <ClockCard
        key={asks}
        heading={forClock ? undefined : 'How long did you play?'}
        source={!forClock ? 'A rough guess is fine.' : last === null ? undefined : `Last time it said ${formatClock(last)}.`}
        fields={shown?.fields ?? EMPTY_CLOCK}
        onChange={(fields) => onChange({ asks, fields })}
        warning={warning}
        optional
        showOptional
      >
        <button
          type="button"
          className="sheet-link"
          disabled={busy}
          onClick={() => onChange({ asks: forClock ? 'length' : 'clock', fields: EMPTY_CLOCK })}
        >
          {forClock ? 'Enter how long I played' : 'Use the in-game clock'}
        </button>
      </ClockCard>

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={busy || !canSave}>
          {busy ? 'Saving…' : warning !== null ? 'Save anyway' : 'Done'}
        </button>
      </div>
    </form>
  )
}
