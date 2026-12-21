import { useState } from 'react'
import { ENTRY_TYPE_OPTIONS, canSaveEntry, toggleEntryType, type EntryScreenGame, type LogEntryType } from '../../logic'

type Props = {
  game: EntryScreenGame
  onSave: (text: string, type: LogEntryType | null) => void
  /** True while the save runs: Save is locked so a double tap can't save twice. */
  busy?: boolean
  error?: string | null
}

// New Entry form (P2.6). Display and typing only; EntryScreen does the saving.
// Look: docs/design/figma/new-entry.jpg, minus the mic button (the iPhone
// keyboard's dictation key does that job) and the AI hint box.
export function EntryForm({ game, onSave, busy = false, error = null }: Props) {
  const [text, setText] = useState('')
  const [type, setType] = useState<LogEntryType | null>(null)
  const canSave = canSaveEntry(text) && !busy

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSave) onSave(text, type)
      }}
    >
      <div className="entry-game">
        <div className="entry-game-art">
          {game.coverArtUrl === null ? (
            <span aria-hidden="true">{game.title.trim().charAt(0).toUpperCase()}</span>
          ) : (
            <img src={game.coverArtUrl} alt={`${game.title} cover art`} />
          )}
        </div>
        <div>
          <p className="entry-game-label">Writing about</p>
          <p className="entry-game-title">{game.title}</p>
        </div>
      </div>

      <div className="entry-box">
        <textarea
          className="entry-text"
          aria-label="Entry text"
          placeholder="What's on your mind?"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="entry-hint">Keep it quick. You can refine it later.</p>
      </div>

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
              aria-pressed={type === option.type}
              onClick={() => setType(toggleEntryType(type, option.type))}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn-primary entry-save" disabled={!canSave}>
        {busy ? 'Saving…' : 'Save entry'}
      </button>
    </form>
  )
}
