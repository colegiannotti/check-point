import { useState } from 'react'
import type { AutoBackup } from '../../data'
import { formatDayTime } from '../../logic'
import { useAutoBackup } from '../autoBackup'
import { useMinuteNow } from '../useMinuteNow'
import { useToast } from '../useToast'

// Settings → Automatic backup (P2.21). Dropbox shows a code to paste here
// instead of sending me back by itself: a home-screen app opens other sites in
// a separate window, and coming back from there could land in Safari, which has
// its own empty copy of Checkpoint.
export function AutoBackupSection({ backup }: { backup: AutoBackup }) {
  const showToast = useToast()
  const { connected, connectUrl, lastBackupAt, refused, running, problem } = useAutoBackup(backup)
  const now = useMinuteNow(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)

  async function attempt(action: () => Promise<void>) {
    setBusy(true)
    setConnectError(null)
    try {
      await action()
    } catch (error) {
      setConnectError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const finish = () =>
    attempt(async () => {
      await backup.finishConnecting(code)
      setCode('')
      showToast({ message: 'Dropbox connected' })
    })

  async function backUpNow() {
    const result = await backup.run({ force: true })
    if (result === 'saved') showToast({ message: 'Backup saved' })
    if (result === 'empty') showToast({ message: 'Nothing to back up yet' })
  }

  function disconnect() {
    const undo = backup.disconnect()
    showToast({ message: 'Dropbox disconnected', actionLabel: 'Undo', onAction: undo })
  }

  const connectButton = (label: string) => (
    <button type="button" className="btn-secondary" disabled={busy} onClick={() => void attempt(backup.startConnecting)}>
      {label}
    </button>
  )

  const shownProblem =
    connectError ?? problem ?? (refused ? 'Dropbox no longer accepts this connection. Connect it again.' : null)

  return (
    <section className="settings-section" aria-label="Automatic backup">
      <h2 className="settings-heading">Automatic backup</h2>
      {connectUrl !== null ? (
        <>
          <p className="muted settings-note">
            1. Open Dropbox, allow access and copy the code it shows.
            <br />
            2. Come back and paste the code here.
          </p>
          <a className="btn-secondary btn-link" href={connectUrl} target="_blank" rel="noopener noreferrer">
            Open Dropbox
          </a>
          <form
            className="settings-code"
            onSubmit={(e) => {
              e.preventDefault()
              void finish()
            }}
          >
            <input
              className="settings-code-input"
              aria-label="Code from Dropbox"
              placeholder="Paste the code"
              value={code}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value)}
            />
            <div className="settings-buttons">
              <button type="button" className="btn-secondary" disabled={busy} onClick={backup.cancelConnecting}>
                Cancel
              </button>
              <button type="submit" className="btn-secondary" disabled={busy || code.trim() === ''}>
                Connect
              </button>
            </div>
          </form>
        </>
      ) : connected ? (
        <>
          <p className="muted settings-note">
            {running
              ? 'Backing up…'
              : lastBackupAt === null
                ? 'No backup yet'
                : `Last backup: ${formatDayTime(lastBackupAt, now)}`}
          </p>
          <div className="settings-buttons">
            <button type="button" className="btn-secondary" onClick={disconnect}>
              Disconnect
            </button>
            {refused ? (
              connectButton('Connect again')
            ) : (
              <button type="button" className="btn-secondary" disabled={running} onClick={() => void backUpNow()}>
                Back up now
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="muted settings-note">
            Saves your whole journal to a private Dropbox folder after every change. One file per day, and older days stay.
          </p>
          {connectButton('Connect Dropbox')}
        </>
      )}
      {shownProblem !== null && !running && (
        <div className="form-error" role="alert">
          {shownProblem}
        </div>
      )}
    </section>
  )
}
