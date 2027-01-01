import { useRef } from 'react'
import { ADD_STAGES, stageLabel, type AddChoice, type AddGameDraft, type PastFields } from '../../logic'
import { LAST_WORDS_MS } from '../lastWords'
import { putKeyboardAway } from '../putKeyboardAway'
import { Chip, DateField, Group, OutcomeField, PastDetailFields, PlatformField, TitleField } from './GameFields'
import { EndlessSwitch } from './Switch'

const CHOICES: readonly AddChoice[] = [...ADD_STAGES, 'alreadyPlayed']

type Props = {
  form: AddGameDraft
  /** Platforms I already use, most used first. */
  platforms: readonly string[]
  onChange: (change: Partial<AddGameDraft>) => void
  /** Gets the title and review as they are once dictation has finished. */
  onSave: (last: { title: string; review: string | null }) => void
  canSave: boolean
  /** The title is in the library already: Save becomes Add anyway. */
  sameTitle: string | null
  busy: boolean
  error: string | null
}

// The Add Game form (P4a.4, P4a.11). Display and typing only; AddGameScreen
// keeps the draft and does the saving.
export function AddGameForm({ form, platforms, onChange, onSave, canSave, sameTitle, busy, error }: Props) {
  const titleRef = useRef<HTMLInputElement>(null)
  const reviewRef = useRef<HTMLTextAreaElement>(null)
  const { past, endless } = form
  const played = form.stage === 'alreadyPlayed'
  const changePast = (change: Partial<PastFields>) => onChange({ past: { ...past, ...change } })

  return (
    <form
      className="entry-form"
      noValidate
      onKeyDown={putKeyboardAway}
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || !canSave) return
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur() // ends dictation
        setTimeout(() => {
          // null = left meanwhile
          if (titleRef.current !== null) onSave({ title: titleRef.current.value, review: reviewRef.current?.value ?? null })
        }, LAST_WORDS_MS)
      }}
    >
      <TitleField inputRef={titleRef} value={form.title} onChange={(title) => onChange({ title })} />
      <EndlessSwitch on={endless} onChange={(on) => onChange({ endless: on })} />

      <Group label="Stage">
        <div className="entry-chips">
          {CHOICES.map((stage) => (
            <Chip key={stage} pressed={form.stage === stage} onClick={() => onChange({ stage })}>
              {stage === 'alreadyPlayed' ? 'Already played' : stageLabel({ stage, endless })}
            </Chip>
          ))}
        </div>
      </Group>

      {played && <OutcomeField value={past} onChange={changePast} endless={endless} />}
      <PlatformField value={form.platform} platforms={platforms} onChange={(platform) => onChange({ platform })} />
      {played ? (
        <PastDetailFields value={past} onChange={changePast} reviewRef={reviewRef} />
      ) : (
        <DateField label="Release date" value={form.date} onChange={(date) => onChange({ date })} />
      )}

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
