import { useState } from 'react'
import {
  entryChanges,
  entrySessionId,
  sessionLabel,
  type EntryDraft,
  type EntryScreenGame,
  type LogEntry,
  type Session,
  type Timestamp,
} from '../../logic'
import { EntryGameHeader, EntryTextBox, EntryTypeChips } from './EntryFields'

type Props = {
  game: EntryScreenGame
  entry: LogEntry
  /** The sessions to pick from (entrySessionOptions), in display order. */
  sessions: readonly Session[]
  now: Timestamp
  onSave: (changes: Partial<EntryDraft>) => void
  onDelete: () => void
  /** True while a save or delete runs: both buttons are locked. */
  busy?: boolean
  error?: string | null
}

// Edit Entry form (P2.7). Display and typing only; EditEntryScreen saves and
// deletes. The session picker is a native <select>, so the iPhone shows its
// own picker.
export function EditEntryForm({ game, entry, sessions, now, onSave, onDelete, busy = false, error = null }: Props) {
  const [text, setText] = useState(entry.text)
  const [type, setType] = useState(entry.type)
  const [sessionId, setSessionId] = useState(() => entrySessionId(entry, sessions))
  const changes = entryChanges(entry, { text, type, sessionId }, sessions)

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (changes !== null && !busy) onSave(changes)
      }}
    >
      <EntryGameHeader label="Entry for" game={game} />
      <EntryTextBox value={text} onChange={setText} />
      <EntryTypeChips value={type} onChange={setType} />

      <label className="entry-session">
        <span className="entry-types-legend">Session</span>
        <select
          className="entry-session-select"
          value={sessionId ?? ''}
          onChange={(e) => setSessionId(e.target.value === '' ? null : e.target.value)}
        >
          <option value="">No session</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {sessionLabel(s, now)}
            </option>
          ))}
        </select>
      </label>

      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary entry-save" disabled={changes === null || busy}>
          Save changes
        </button>
        <button type="button" className="btn-danger" disabled={busy} onClick={onDelete}>
          Delete entry
        </button>
      </div>
    </form>
  )
}
