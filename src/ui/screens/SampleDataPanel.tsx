import { useState } from 'react'
import type { SampleVariant } from '../../data'

const LABELS: Record<SampleVariant, string> = {
  full: 'Full',
  noCurrentGame: 'No current game',
  nothingQueued: 'Nothing queued',
  sessionAtMax: 'Session at 4 hours',
  forgottenSession: 'Forgotten session',
}

type Props = {
  /** Wipes this preview's data and seeds the variant (resetSampleData). */
  reset: (variant: SampleVariant) => Promise<void>
}

// Preview-only Settings section (P2.4): swap the sample data so every Home
// state and session pop-up can be seen on the phone. SettingsScreen renders it only when
// __SEED_SAMPLE_DATA__ is true (dev and PR previews), so the real app's build
// drops it, and resetSampleData with it.
export function SampleDataPanel({ reset }: Props) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function load(variant: SampleVariant) {
    setBusy(true)
    try {
      await reset(variant)
      setStatus({ ok: true, text: `Loaded: ${LABELS[variant]}` })
    } catch (error) {
      setStatus({ ok: false, text: `Couldn't load sample data: ${(error as Error).message}` })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-section" aria-label="Sample data">
      <h2 className="settings-heading">Sample data (preview only)</h2>
      <p className="muted">Replaces everything in this preview with a sample set.</p>
      <div className="sample-buttons">
        {(Object.keys(LABELS) as SampleVariant[]).map((variant) => (
          <button key={variant} type="button" className="btn-secondary" disabled={busy} onClick={() => void load(variant)}>
            {LABELS[variant]}
          </button>
        ))}
      </div>
      {status !== null &&
        (status.ok ? (
          <p className="muted">{status.text}</p>
        ) : (
          <p className="form-error" role="alert">
            {status.text}
          </p>
        ))}
    </section>
  )
}
