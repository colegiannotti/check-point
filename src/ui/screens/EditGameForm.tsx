import { useRef } from 'react'
import type { EditableGame, EditGameForm as Form } from '../../logic'
import { LAST_WORDS_MS } from '../lastWords'
import { putKeyboardAway } from '../putKeyboardAway'
import { DateField, OutcomeField, PastDetailFields, PlatformField, TitleField } from './GameFields'
import { EndlessSwitch } from './Switch'

type Props = {
  editable: EditableGame
  form: Form
  platforms: readonly string[]
  onChange: (form: Form) => void
  /** Gets the form as it is once dictation has finished. */
  onSave: (form: Form) => void
  /** Something changed, and there is a title. */
  canSave: boolean
  /** Another game has this title: Save becomes Save anyway. */
  sameTitle: string | null
  /** What goes with the game when it's deleted, or null. */
  alsoDeletes: string | null
  onDelete: () => void
  busy: boolean
  error: string | null
}

// The Edit game form (P4a.11). Display and typing only; EditGameScreen keeps
// the draft, saves and deletes.
export function EditGameForm({ editable, form, platforms, onChange, onSave, canSave, sameTitle, alsoDeletes, onDelete, busy, error }: Props) {
  const titleRef = useRef<HTMLInputElement>(null)
  const reviewRef = useRef<HTMLTextAreaElement>(null)
  const { past } = form
  const change = (changes: Partial<Form>) => onChange({ ...form, ...changes })
  const changePast = (changes: Partial<NonNullable<Form['past']>>) => past && change({ past: { ...past, ...changes } })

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
          if (titleRef.current === null) return // left meanwhile
          onSave({ ...form, title: titleRef.current.value, past: past && { ...past, review: reviewRef.current?.value ?? past.review } })
        }, LAST_WORDS_MS)
      }}
    >
      <TitleField inputRef={titleRef} value={form.title} onChange={(title) => change({ title })} />
      <EndlessSwitch on={form.endless} onChange={(endless) => change({ endless })} />
      {past && <OutcomeField value={past} onChange={changePast} endless={form.endless} stored={editable.pastRun?.outcome ?? undefined} />}
      <PlatformField value={form.platform} platforms={platforms} onChange={(platform) => change({ platform })} />
      {past && <PastDetailFields value={past} onChange={changePast} reviewRef={reviewRef} hoursLocked={editable.hours === null} />}
      <DateField label="Release date" value={form.date} onChange={(date) => change({ date })} />

      {(error ?? sameTitle) !== null && (
        <p className="form-error" role="alert">
          {error ?? sameTitle}
        </p>
      )}

      <div className="entry-actions">
        <button type="submit" className="btn-primary clock-start" disabled={busy || !canSave}>
          {busy ? 'Saving…' : sameTitle !== null ? 'Save anyway' : 'Save changes'}
        </button>
        <button type="button" className="btn-danger" disabled={busy} onClick={onDelete}>
          Delete game
        </button>
        {alsoDeletes !== null && <p className="muted game-delete-hint">{alsoDeletes}</p>}
      </div>
    </form>
  )
}
