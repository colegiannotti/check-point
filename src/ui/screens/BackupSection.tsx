import { useRef, useState } from 'react'
import { exportAll, getAppData } from '../../data'
import { ImportError, parseImport, type ExportFile, type ExportTables } from '../../logic'
import { useToast } from '../useToast'
import { saveBackup } from './saveBackup'

/** A checked backup file, and what's on this phone to compare it with. */
export interface PickedBackup {
  text: string
  file: ExportFile
  onPhone: ExportTables
}

type Props = {
  /** A good file was picked. Nothing is replaced yet: ImportCard asks first. */
  onPicked: (picked: PickedBackup) => void
}

// Export and Import (P2.11). A file that can't be imported is refused here,
// before the pop-up.
export function BackupSection({ onPicked }: Props) {
  const showToast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ text: string; details: string[] } | null>(null)

  async function run(what: string, action: () => Promise<void>) {
    setBusy(true)
    setProblem(null)
    try {
      await action()
    } catch (error) {
      if (error instanceof ImportError) setProblem({ text: "This file can't be imported:", details: error.problems })
      else setProblem({ text: `Couldn't ${what}: ${(error as Error).message}`, details: [] })
    } finally {
      setBusy(false)
    }
  }

  const doExport = () =>
    run('export', async () => {
      if ((await saveBackup()) === 'saved') showToast({ message: 'Backup saved' })
    })

  const check = (picked: File) =>
    run('read the file', async () => {
      const text = await picked.text()
      const file = parseImport(text)
      const now = await exportAll(getAppData().db, { exportedAt: new Date().toISOString(), appVersion: __APP_VERSION__ })
      onPicked({ text, file, onPhone: now.tables })
    })

  return (
    <section className="settings-section" aria-label="Backup">
      <h2 className="settings-heading">Backup</h2>
      <p className="muted settings-note">
        Your journal is only on this device. Export saves all of it as one file. Import replaces it with a file you saved.
      </p>
      <div className="settings-buttons">
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => void doExport()}>
          Export
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          Import
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) void check(picked)
          e.target.value = '' // so picking the same file again counts as a change
        }}
      />
      {problem !== null && (
        <div className="form-error" role="alert">
          <p>{problem.text}</p>
          {problem.details.length > 0 && (
            <ul className="settings-problems">
              {problem.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
