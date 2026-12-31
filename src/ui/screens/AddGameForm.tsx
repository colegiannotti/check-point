import { useRef, type ReactNode } from 'react'
import { ADD_STAGES, stageLabel, type AddGameDraft } from '../../logic'
import { LAST_WORDS_MS } from '../lastWords'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** More than this and the buttons push the rest of the form down. */
const PLATFORM_CHIPS = 5

type Props = {
  form: AddGameDraft
  /** Platforms I already use, most used first. */
  platforms: readonly string[]
  onChange: (change: Partial<AddGameDraft>) => void
  /** Gets the title as it is once dictation has finished. */
  onSave: (title: string) => void
  canSave: boolean
  /** The title is in the library already: Save becomes Add anyway. */
  sameTitle: string | null
  busy: boolean
  error: string | null
}

// The Add Game form (P4a.4). Display and typing only; AddGameScreen keeps the
// draft and does the saving.
export function AddGameForm({ form, platforms, onChange, onSave, canSave, sameTitle, busy, error }: Props) {
  const titleRef = useRef<HTMLInputElement>(null)
  const { date } = form
  const setDate = (change: Partial<typeof date>) => onChange({ date: { ...date, ...change } })

  return (
    <form
      className="entry-form"
      noValidate
      onKeyDown={(e) => {
        // The keyboard's Done key puts it away. Sending the form would skip the fields below.
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          e.target.blur()
        }
      }}
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || !canSave) return
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur() // ends dictation
        setTimeout(() => {
          if (titleRef.current !== null) onSave(titleRef.current.value) // null = left meanwhile
        }, LAST_WORDS_MS)
      }}
    >
      <div>
        <label className="entry-types-legend add-game-label" htmlFor="add-game-title">
          Title
        </label>
        <input
          ref={titleRef}
          id="add-game-title"
          className="settings-code-input"
          autoCapitalize="words"
          autoComplete="off"
          enterKeyHint="done"
          value={form.title}
          onChange={(e) => onChange({ title: e.target.value })}
        />
      </div>

      <Group label="Stage">
        <div className="entry-chips">
          {ADD_STAGES.map((stage) => (
            <Chip key={stage} pressed={form.stage === stage} onClick={() => onChange({ stage })}>
              {stageLabel({ stage, endless: form.endless })}
            </Chip>
          ))}
        </div>
      </Group>

      <Group label="Platform" optional>
        {platforms.length > 0 && (
          <div className="entry-chips add-game-platforms">
            {platforms.slice(0, PLATFORM_CHIPS).map((platform) => {
              const pressed = form.platform.trim().toLowerCase() === platform.toLowerCase()
              return (
                <Chip key={platform} pressed={pressed} onClick={() => onChange({ platform: pressed ? '' : platform })}>
                  {platform}
                </Chip>
              )
            })}
          </div>
        )}
        <input
          className="settings-code-input"
          aria-label="Platform"
          placeholder={platforms.length > 0 ? 'Or type another' : 'PS5, Switch, PC…'}
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="done"
          value={form.platform}
          onChange={(e) => onChange({ platform: e.target.value })}
        />
      </Group>

      <Group label="Release date" optional>
        <div className="add-game-date">
          <input
            className="settings-code-input"
            aria-label="Year"
            placeholder="Year"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={date.year}
            onChange={(e) => setDate({ year: e.target.value })}
          />
          <select className="entry-session-select" aria-label="Month" value={date.month} onChange={(e) => setDate({ month: e.target.value })}>
            <option value="">Month</option>
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
          <select className="entry-session-select" aria-label="Day" value={date.day} onChange={(e) => setDate({ day: e.target.value })}>
            <option value="">Day</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </Group>

      <button
        type="button"
        role="switch"
        aria-checked={form.endless}
        className="game-menu-switch"
        onClick={() => onChange({ endless: !form.endless })}
      >
        <span>
          Endless
          <span className="game-menu-hint">A game with no ending, like Balatro</span>
        </span>
        <span className="switch" aria-hidden="true" />
      </button>

      {(error ?? sameTitle) !== null && (
        <p className="form-error" role="alert">
          {error ?? sameTitle}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={busy || !canSave}>
          {busy ? 'Saving…' : sameTitle !== null ? 'Add anyway' : 'Add game'}
        </button>
      </div>
    </form>
  )
}

function Group({ label, optional = false, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <fieldset className="entry-types">
      <legend className="entry-types-legend">
        {label} {optional && <span className="muted">Optional</span>}
      </legend>
      {children}
    </fieldset>
  )
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="entry-chip" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  )
}
