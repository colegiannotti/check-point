import { ENTRY_TYPE_OPTIONS, toggleEntryType, type EntryScreenGame, type LogEntryType } from '../../logic'

// The parts New Entry and Edit Entry share: the game header, the text box and
// the type chips. Display only; each form keeps its own state.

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

type TextProps = { value: string; onChange: (text: string) => void; hint?: string }

export function EntryTextBox({ value, onChange, hint }: TextProps) {
  return (
    <div className="entry-box">
      <textarea
        className="entry-text"
        aria-label="Entry text"
        placeholder="What's on your mind?"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint !== undefined && <p className="entry-hint">{hint}</p>}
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
