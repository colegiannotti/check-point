import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import { endSessionPrompt, formatPlaytime, routeHash, type EndSessionPrompt, type EndSessionReady } from '../../logic'
import { Shell } from '../Shell'
import { useToast } from '../useToast'
import { EndSessionForm } from './EndSessionForm'
import { loadHomeRecords } from './loadHomeRecords'
import './screens.css'

// End session (P2.9): asks for the in-game clock, then ends. Read once when it
// opens, which also fixes the end time: I stopped playing when I tapped End on
// Home, however long the clock takes to enter. Back saves nothing, and the
// session keeps running.
export function EndSessionScreen() {
  const { repos } = getAppData()
  const showToast = useToast()
  const [prompt, setPrompt] = useState<EndSessionPrompt | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const openedAt = new Date().toISOString()
    void (async () => {
      const found = endSessionPrompt(await loadHomeRecords(repos), openedAt)
      if (!cancelled) setPrompt(found)
    })()
    return () => {
      cancelled = true
    }
  }, [repos])

  async function end({ sessionId, endsAt, sessionMinutes }: EndSessionReady, clockMinutes: number) {
    setBusy(true)
    setError(null)
    try {
      await repos.sessions.end(sessionId, { endedAt: endsAt, clockMinutes })
      showToast({ message: `Session ended · ${formatPlaytime(Math.floor(sessionMinutes))}` })
      // replace, not a new history entry: Back from Home shouldn't reopen the prompt.
      window.location.replace(routeHash({ screen: 'home' }))
    } catch (endError) {
      setError(`Couldn't end the session: ${(endError as Error).message}`)
      setBusy(false)
    }
  }

  return (
    <Shell title="End session">
      {prompt === undefined ? (
        <p className="muted">Loading…</p>
      ) : prompt.kind === 'unavailable' ? (
        <div className="settings-section">
          <p>No session is running, so there’s nothing to end.</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <EndSessionForm prompt={prompt} onEnd={(m) => void end(prompt, m)} busy={busy} error={error} />
      )}
    </Shell>
  )
}
