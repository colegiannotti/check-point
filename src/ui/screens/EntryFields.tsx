import { useRef, useState } from 'react'
import { ENTRY_TYPE_OPTIONS, toggleEntryType, type EntryScreenGame, type LogEntryType } from '../../logic'

// The parts New Entry and Edit Entry share: the game header, the text box and
// the type chips. The text and type live in the draft store, not here.

export function EntryGameHeader({ label, game }: { label: string; game: EntryScreenGame }) {
  return (
    <div className="entry-game">
      <div className="entry-game-art">
        {game.coverArtUrl === null ? (
          <span aria-hidden="true">{game.title.trim().charAt(0).toUpperCase()}</span>
        ) : (
          <img src={game.coverArtUrl} alt={`${game.title} cover art`} />
        )}
      </div>
      <div>
        <p className="entry-game-label">{label}</p>
        <p className="entry-game-title">{game.title}</p>
      </div>
    </div>
  )
}

/** How long after a tap late words may still arrive from dictation. Too short to notice. */
const LAST_WORDS_MS = 50

type TextProps = {
  value: string
  onChange: (text: string) => void
  /** Gets the text as it is once dictation has finished. */
  onSave: (text: string) => void
  canSave: boolean
  /** The button opposite Save: Clear, or dropping an unfinished edit. */
  other?: { label: string; onClick: () => void; disabled?: boolean }
  /** True while a save runs: nothing can be typed or tapped. */
  busy: boolean
}

// The text box, with its buttons in its own bottom row, so they stay above the
// open keyboard (P2.15). The box has a fixed height; longer text scrolls in it.
export function EntryTextBox({ value, onChange, onSave, canSave, other, busy }: TextProps) {
  const boxRef = useRef<HTMLTextAreaElement>(null)
  // True from a tap until its last words are in: typing still counts, taps don't.
  const [finishing, setFinishing] = useState(false)
  // The text being saved. Shown while busy, because the draft behind `value` goes first.
  const [saving, setSaving] = useState('')
  const locked = busy || finishing

  /**
   * Runs an action on the finished text. Leaving the box ends dictation, but
   * iOS can deliver its last words just after that, so wait a moment and read
   * the box itself. If the screen was left meanwhile, do nothing.
   */
  function afterLastWords(action: (text: string) => void) {
    boxRef.current?.blur()
    setFinishing(true)
    setTimeout(() => {
      if (boxRef.current === null) return
      setFinishing(false)
      action(boxRef.current.value)
    }, LAST_WORDS_MS)
  }

  return (
    <div className="entry-box">
      <textarea
        ref={boxRef}
        className="entry-text"
        aria-label="Entry text"
        placeholder="What's on your mind?"
        value={busy ? saving || value : value}
        readOnly={busy}
        onChange={(e) => {
          if (!busy) onChange(e.target.value)
        }}
      />
      <div className="entry-box-row">
        {other !== undefined && (
          <button
            type="button"
            className="entry-other"
            disabled={locked || other.disabled}
            onClick={() => afterLastWords(other.onClick)}
          >
            {other.label}
          </button>
        )}
        <button
          type="button"
          className="btn-primary entry-save"
          disabled={locked || !canSave}
          onClick={() =>
            afterLastWords((text) => {
              setSaving(text)
              onSave(text)
            })
          }
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}

type ChipsProps = { value: LogEntryType | null; onChange: (type: LogEntryType | null) => void }

export function EntryTypeChips({ value, onChange }: ChipsProps) {
  return (
    <fieldset className="entry-types">
      <legend className="entry-types-legend">
        Entry type <span className="muted">Optional</span>
      </legend>
      <div className="entry-chips">
        {ENTRY_TYPE_OPTIONS.map((option) => (
          <button
            key={option.type}
            type="button"
            className="entry-chip"
            aria-pressed={value === option.type}
            onClick={() => onChange(toggleEntryType(value, option.type))}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
