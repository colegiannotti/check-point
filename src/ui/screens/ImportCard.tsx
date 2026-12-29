import { useEffect, useRef, useState } from 'react'
import { getAppData, importJson } from '../../data'
import { backupCounts, formatCounts, formatDayTime, hasNoRecords, importTitle } from '../../logic'
import { useTapGuard } from '../useTapGuard'
import { useToast } from '../useToast'
import type { PickedBackup } from './BackupSection'
import { saveBackup } from './saveBackup'

type Props = {
  picked: PickedBackup
  onClose: () => void
}

// The last check before an import replaces everything (P2.11). It backs up
// what's on the phone first, and replaces nothing unless that worked. Going on
// without a backup is its own button, shown only once the backup has failed.
export function ImportCard({ picked, onClose }: Props) {
  const { file, onPhone, text } = picked
  const showToast = useToast()
  const guard = useTapGuard()
  const [openedAt] = useState(() => new Date().toISOString())
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<'cancelled' | 'backupFailed' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const nothingToLose = hasNoRecords(onPhone)

  // The share sheet can stay open for a while. Once this pop-up has gone, its
  // answer must not replace anything.
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => void (open.current = false)
  }, [])

  async function replace(backUpFirst: boolean) {
    if (guard.isStray()) return
    setBusy(true)
    setStatus(null)
    setError(null)
    let backedUp = !backUpFirst
    try {
      if (backUpFirst) {
        const result = await saveBackup()
        if (!open.current) return
        if (result === 'cancelled') {
          setStatus('cancelled')
          return
        }
        backedUp = true
      }
      await importJson(getAppData().db, text)
      showToast({ message: `Imported ${formatCounts(backupCounts(file.tables))}` })
      onClose()
    } catch (failure) {
      const { message } = failure as Error
      if (!backedUp) setStatus('backupFailed')
      setError(`Couldn't ${backedUp ? 'import' : 'save the backup'}: ${message}. Nothing was replaced.`)
    } finally {
      guard.arm()
      setBusy(false)
    }
  }

  return (
    <div className="entry-form">
      <h2 className="sheet-title">{importTitle(onPhone)}</h2>
      <dl className="import-compare">
        <div>
          <dt>File from {formatDayTime(file.exportedAt, openedAt)}</dt>
          <dd>{formatCounts(backupCounts(file.tables))}</dd>
        </div>
        {!nothingToLose && (
          <div>
            <dt>On this device now</dt>
            <dd>{formatCounts(backupCounts(onPhone))}</dd>
          </div>
        )}
      </dl>
      {!nothingToLose && (
        <p className="sheet-text">First saves a backup of what’s here now, then replaces all of it with the file.</p>
      )}
      {status === 'cancelled' && (
        <p className="sheet-result" role="status">
          The backup wasn’t saved. Nothing was replaced.
        </p>
      )}
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="entry-actions">
        <button type="button" className="btn-primary clock-start" disabled={busy} onClick={() => void replace(!nothingToLose)}>
          {nothingToLose ? 'Import' : 'Back up and replace'}
        </button>
        {status === 'backupFailed' && (
          <button type="button" className="btn-danger" disabled={busy} onClick={() => void replace(false)}>
            Replace without a backup
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={() => !guard.isStray() && onClose()}>
          Cancel
        </button>
      </div>
    </div>
  )
}
