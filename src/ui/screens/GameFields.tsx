import type { ReactNode, Ref } from 'react'
import { pastOutcome, pastOutcomes, stageLabel, TIERS, type DateFields, type PastFields, type PlaythroughOutcome } from '../../logic'

// The fields Add Game and Edit game share (P4a.4, P4a.11). Display and typing
// only: the screens keep what's typed.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** More than this and the buttons push the rest of the form down. */
const PLATFORM_CHIPS = 5

export function TitleField({ inputRef, value, onChange }: { inputRef: Ref<HTMLInputElement>; value: string; onChange: (title: string) => void }) {
  return (
    <div>
      <label className="entry-types-legend add-game-label" htmlFor="game-title">
        Title
      </label>
      <input
        ref={inputRef}
        id="game-title"
        className="settings-code-input"
        autoCapitalize="words"
        autoComplete="off"
        enterKeyHint="done"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

type PlatformProps = {
  value: string
  /** Platforms I already use, most used first. */
  platforms: readonly string[]
  onChange: (platform: string) => void
}

export function PlatformField({ value, platforms, onChange }: PlatformProps) {
  return (
    <Group label="Platform" optional>
      {platforms.length > 0 && (
        <div className="entry-chips add-game-platforms">
          {platforms.slice(0, PLATFORM_CHIPS).map((platform) => {
            const pressed = value.trim().toLowerCase() === platform.toLowerCase()
            return (
              <Chip key={platform} pressed={pressed} onClick={() => onChange(pressed ? '' : platform)}>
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
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Group>
  )
}

export function DateField({ label, value, onChange }: { label: string; value: DateFields; onChange: (date: DateFields) => void }) {
  return (
    <Group label={label} optional>
      <div className="add-game-date">
        <input
          className="settings-code-input"
          aria-label="Year"
          placeholder="Year"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={value.year}
          onChange={(e) => onChange({ ...value, year: e.target.value })}
        />
        <select className="entry-session-select" aria-label="Month" value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })}>
          <option value="">Month</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
        <select className="entry-session-select" aria-label="Day" value={value.day} onChange={(e) => onChange({ ...value, day: e.target.value })}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>
      </div>
    </Group>
  )
}

export function EndlessSwitch({ on, onChange }: { on: boolean; onChange: (endless: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="game-menu-switch" onClick={() => onChange(!on)}>
      <span>
        Endless
        <span className="game-menu-hint">A game with no ending, like Balatro</span>
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  )
}

type PastProps = { value: PastFields; onChange: (change: Partial<PastFields>) => void }

export function OutcomeField({ value, onChange, endless, stored }: PastProps & { endless: boolean; stored?: PlaythroughOutcome }) {
  return (
    <Group label="How it ended">
      <div className="entry-chips">
        {pastOutcomes(endless, stored).map((outcome) => (
          <Chip key={outcome} pressed={pastOutcome(value, endless, stored) === outcome} onClick={() => onChange({ outcome })}>
            {stageLabel({ stage: outcome, endless })}
          </Chip>
        ))}
      </div>
    </Group>
  )
}

/** What I still know about a game I played before: when it ended, hours, tier, review. */
export function PastDetailFields({ value, onChange, reviewRef, hoursLocked = false }: PastProps & { reviewRef: Ref<HTMLTextAreaElement>; hoursLocked?: boolean }) {
  return (
    <>
      <DateField label="Ended" value={value.ended} onChange={(ended) => onChange({ ended })} />
      {!hoursLocked && (
        <Group label="Hours played" optional>
          <input
            className="settings-code-input game-hours"
            aria-label="Hours played"
            placeholder="42.5"
            inputMode="decimal"
            autoComplete="off"
            maxLength={8}
            value={value.hours}
            onChange={(e) => onChange({ hours: e.target.value })}
          />
        </Group>
      )}
      <Group label="Tier" optional>
        <div className="game-tiers">
          {TIERS.map((tier) => (
            <button key={tier} type="button" className="entry-chip" aria-pressed={value.tier === tier} onClick={() => onChange({ tier: value.tier === tier ? null : tier })}>
              {tier}
            </button>
          ))}
        </div>
      </Group>
      <div>
        <label className="entry-types-legend add-game-label" htmlFor="game-review">
          Review <span className="muted">Optional</span>
        </label>
        <textarea
          ref={reviewRef}
          id="game-review"
          className="settings-code-input game-review"
          rows={3}
          value={value.review}
          onChange={(e) => onChange({ review: e.target.value })}
        />
      </div>
    </>
  )
}

export function Group({ label, optional = false, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <fieldset className="entry-types">
      <legend className="entry-types-legend">
        {label} {optional && <span className="muted">Optional</span>}
      </legend>
      {children}
    </fieldset>
  )
}

export function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="entry-chip" aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  )
}
