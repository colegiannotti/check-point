import { useState } from 'react'
import { getAppData, SessionLimitError } from '../../data'
import { sessionMaxOptions } from '../../logic'
import { useLiveData } from '../useLiveData'

// The session limit (P2.11): saved as soon as one is picked. A list rather than
// − / + buttons, so stepping past a short limit can't close a running session.
export function SessionLimitSection() {
  const { repos } = getAppData()
  const settings = useLiveData(() => repos.settings.get(), [repos])
  const [error, setError] = useState<string | null>(null)

  async function save(sessionMaxMinutes: number) {
    setError(null)
    try {
      await repos.settings.update({ sessionMaxMinutes })
    } catch (saveError) {
      const { message } = saveError as Error
      setError(saveError instanceof SessionLimitError ? message : `Couldn't save: ${message}`)
    }
  }

  return (
    <section className="settings-section" aria-label="Sessions">
      <h2 className="settings-heading">Sessions</h2>
      <label className="settings-row">
        <span>Ask if I’m still playing after</span>
        {settings !== undefined && (
          <select
            className="entry-session-select settings-select"
            value={settings.sessionMaxMinutes}
            onChange={(e) => void save(Number(e.target.value))}
          >
            {sessionMaxOptions(settings.sessionMaxMinutes).map(({ minutes, label }) => (
              <option key={minutes} value={minutes}>
                {label}
              </option>
            ))}
          </select>
        )}
      </label>
      <p className="muted settings-note">With no answer in 10 minutes, the session ends by itself.</p>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
