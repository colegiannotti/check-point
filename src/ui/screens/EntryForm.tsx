import { useState } from 'react'
import { canSaveEntry, type EntryScreenGame, type LogEntryType } from '../../logic'
import { EntryGameHeader, EntryTextBox, EntryTypeChips } from './EntryFields'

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
      <EntryGameHeader label="Writing about" game={game} />
      <EntryTextBox value={text} onChange={setText} hint="Keep it quick. You can refine it later." />
      <EntryTypeChips value={type} onChange={setType} />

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
