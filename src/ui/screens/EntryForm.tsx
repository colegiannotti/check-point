import { canSaveEntry, type EntryScreenGame, type LogEntryType } from '../../logic'
import { EntryGameHeader, EntryTextBox, EntryTypeChips } from './EntryFields'

type Value = { text: string; type: LogEntryType | null }

type Props = {
  game: EntryScreenGame
  value: Value
  onChange: (value: Value) => void
  onClear: () => void
  onSave: (text: string, type: LogEntryType | null) => void
  /** True while the save runs, so a double tap can't save twice. */
  busy?: boolean
  error?: string | null
}

// New Entry form (P2.6, P2.15). Display and typing only; EntryScreen keeps the
// draft and does the saving. No mic button: the iPhone keyboard's dictation
// key does that job.
export function EntryForm({ game, value, onChange, onClear, onSave, busy = false, error = null }: Props) {
  return (
    <div className="entry-form entry-writing">
      <EntryGameHeader label="Writing about" game={game} />
      <EntryTextBox
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        other={{ label: 'Clear', onClick: onClear, disabled: value.text === '' }}
        onSave={(text) => {
          if (canSaveEntry(text)) onSave(text, value.type)
        }}
        canSave={canSaveEntry(value.text)}
        busy={busy}
      />
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <EntryTypeChips value={value.type} onChange={(type) => onChange({ ...value, type })} />
    </div>
  )
}
