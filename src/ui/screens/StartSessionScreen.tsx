import { useEffect, useState } from 'react'
import { getAppData } from '../../data'
import { routeHash, startSessionPrompt, type Id, type StartSessionPrompt } from '../../logic'
import { Shell } from '../Shell'
import { StartSessionForm } from './StartSessionForm'
import './screens.css'

const UNAVAILABLE_TEXT = {
  noGame: 'Pick a game first. A session belongs to the game you’re playing.',
  noPlaythrough: 'This game has no open playthrough to start a session on.',
  sessionOpen: 'A session is already running. End it from Home first.',
}

// Start session (P2.8): asks for the in-game clock, then starts. Read once when
// it opens (not live), so the numbers can't change while typing. The session's
// start time is the tap here, not the one on Home; Back starts nothing.
export function StartSessionScreen() {
  const { repos } = getAppData()
  const [prompt, setPrompt] = useState<StartSessionPrompt | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [games, playthroughs, sessions, entries, clockReadings, settings] = await Promise.all([
        repos.games.list(),
        repos.playthroughs.list(),
        repos.sessions.list(),
        repos.logEntries.list(),
        repos.clockReadings.list(),
        repos.settings.get(),
      ])
      const { pinnedGameId, sessionMaxMinutes } = settings
      const found = startSessionPrompt(
        { games, playthroughs, sessions, entries, clockReadings, pinnedGameId, sessionMaxMinutes },
        new Date().toISOString(),
      )
      if (!cancelled) setPrompt(found)
    })()
    return () => {
      cancelled = true
    }
  }, [repos])

  async function start(playthroughId: Id, clockMinutes: number | null) {
    setBusy(true)
    setError(null)
    try {
      await repos.sessions.start(playthroughId, clockMinutes === null ? {} : { clockMinutes })
      // replace, not a new history entry: Back from Home shouldn't reopen the prompt.
      window.location.replace(routeHash({ screen: 'home' }))
    } catch (startError) {
      setError(`Couldn't start the session: ${(startError as Error).message}`)
      setBusy(false)
    }
  }

  return (
    <Shell title="Start session">
      {prompt === undefined ? (
        <p className="muted">Loading…</p>
      ) : prompt.kind === 'unavailable' ? (
        <div className="settings-section">
          <p>{UNAVAILABLE_TEXT[prompt.reason]}</p>
          <a className="btn-secondary" href={routeHash({ screen: 'home' })}>
            Back to Home
          </a>
        </div>
      ) : (
        <StartSessionForm prompt={prompt} onStart={(m) => void start(prompt.playthroughId, m)} busy={busy} error={error} />
      )}
    </Shell>
  )
}
