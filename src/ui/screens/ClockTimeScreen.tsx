import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import { clockTimeScreen, routeHash, type ClockTimeChanges, type ClockTimeInput, type ClockTimeScreen, type Id } from '../../logic'
import { goBack } from '../navigation'
import { Shell } from '../Shell'
import { useToast, useUndoToast } from '../useToast'
import { ClockTimeForm } from './ClockTimeForm'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

/** Add a clock time without a session, for now or an earlier moment (P4a.6). */
export function AddClockScreen({ playthroughId }: { playthroughId: Id }) {
  return <ClockTime title="Add clock time" target={{ playthroughId }} />
}

/** Change or delete a saved clock time (P4a.6). */
export function EditClockScreen({ readingId }: { readingId: Id }) {
  return <ClockTime title="Clock time" target={{ readingId }} />
}

type Loaded = { screen: ClockTimeScreen; input: ClockTimeInput }

// Like Edit Entry it reads once when it opens, so nothing replaces what I type.
// App gives each target a key, so `target` never changes.
function ClockTime({ title, target }: { title: string; target: { playthroughId: Id } | { readingId: Id } }) {
  const { repos } = getAppData()
  const showToast = useToast()
  const showUndo = useUndoToast()
  // undefined = still reading; null = it's gone.
  const [loaded, setLoaded] = useState<Loaded | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [opened] = useState(target)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const input = await loadHomeRecords(repos)
        const screen = clockTimeScreen(opened, input, new Date().toISOString())
        if (!cancelled) setLoaded(screen && { screen, input })
      } catch (loadError) {
        if (!cancelled) setError(`Couldn't open it: ${(loadError as Error).message}`)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [repos, opened])

  async function run(what: string, action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      goBack()
    } catch (failure) {
      setError(`Couldn't ${what}: ${(failure as Error).message}`)
      setBusy(false)
    }
  }

  const save = ({ screen }: Loaded, changes: ClockTimeChanges, clockConfirmed: boolean) =>
    run('save', async () => {
      if (screen.readingId !== null) {
        await repos.clockReadings.edit(screen.readingId, changes, { clockConfirmed })
        showToast({ message: 'Changes saved' })
        return
      }
      const { id } = await repos.clockReadings.record(
        { playthroughId: screen.playthroughId, sessionId: null, inGameMinutes: changes.inGameMinutes!, takenAt: changes.takenAt!, source: 'manual' },
        { clockConfirmed },
      )
      showUndo('Clock time saved', () => repos.clockReadings.softDelete(id))
    })

  const remove = (id: Id) =>
    run('delete it', async () => {
      await repos.clockReadings.softDelete(id)
      showUndo('Clock time deleted', () => repos.clockReadings.restore(id))
    })

  return (
    <Shell title={title}>
      {loaded === undefined ? (
        error === null ? (
          <p className="muted">Loading…</p>
        ) : (
          <p className="form-error" role="alert">
            {error}
          </p>
        )
      ) : loaded === null ? (
        <div className="settings-section">
          <p>This clock time was deleted or doesn't exist.</p>
          <a className="btn-secondary btn-link" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <ClockTimeForm
          {...loaded}
          onSave={(changes, confirmed) => void save(loaded, changes, confirmed)}
          onDelete={loaded.screen.readingId === null ? undefined : () => void remove(loaded.screen.readingId!)}
          busy={busy}
          error={error}
        />
      )}
    </Shell>
  )
}
