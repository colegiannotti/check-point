import {
  entryChanges,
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
  /** What the form shows: the unfinished edit, or the saved entry. */
  value: EntryDraft
  onChange: (value: EntryDraft) => void
  /** The sessions to pick from (entrySessionOptions), in display order. */
  sessions: readonly Session[]
  now: Timestamp
  onSave: (changes: Partial<EntryDraft>) => void
  onDelete: () => void
  /** Drops the unfinished edit. Set only when one was brought back. */
  onUseSaved?: () => void
  /** True while a save or delete runs: everything is locked. */
  busy?: boolean
  error?: string | null
}

// Edit Entry form (P2.7, P2.15). Display and typing only; EditEntryScreen keeps
// the draft, saves and deletes. The session picker is a native <select>, so
// the iPhone shows its own picker.
export function EditEntryForm({
  game, entry, value, onChange, sessions, now, onSave, onDelete, onUseSaved, busy = false, error = null,
}: Props) {
  return (
    <div className="entry-form entry-writing">
      <EntryGameHeader label="Entry for" game={game} />
      <EntryTextBox
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        onSave={(text) => {
          const changes = entryChanges(entry, { ...value, text }, sessions)
          if (changes !== null) onSave(changes)
        }}
        other={onUseSaved && { label: 'Use saved version', onClick: onUseSaved }}
        canSave={entryChanges(entry, value, sessions) !== null}
        busy={busy}
      />
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <EntryTypeChips value={value.type} onChange={(type) => onChange({ ...value, type })} />

      <label className="entry-session">
        <span className="entry-types-legend">Session</span>
        <select
          className="entry-session-select"
          value={value.sessionId ?? ''}
          onChange={(e) => onChange({ ...value, sessionId: e.target.value === '' ? null : e.target.value })}
        >
          <option value="">No session</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {sessionLabel(s, now)}
            </option>
          ))}
        </select>
      </label>

      <div className="entry-actions">
        <button type="button" className="btn-danger" disabled={busy} onClick={onDelete}>
          Delete entry
        </button>
      </div>
    </div>
  )
}
