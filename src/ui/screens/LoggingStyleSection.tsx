import { useState } from 'react'
import { getAppData } from '../../data'
import { usesWeekly, type LoggingStyle } from '../../logic'
import { useLiveData } from '../useLiveData'
import { LOGGING_STYLE_OPTIONS, LOGGING_STYLE_TEXT } from './loggingStyles'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

// The ways to log (P2.19, P2.22): saved as soon as one is picked. It goes for
// every game without a choice of its own, which is on the game's page (P4a.5).
export function LoggingStyleSection() {
  const { repos } = getAppData()
  const settings = useLiveData(() => repos.settings.get(), [repos])
  const games = useLiveData(() => repos.games.list(), [repos])
  const [error, setError] = useState<string | null>(null)

  async function save(changes: { loggingStyle: LoggingStyle } | { weeklyDay: number }) {
    setError(null)
    try {
      await repos.settings.update(changes)
    } catch (saveError) {
      setError(`Couldn't save: ${(saveError as Error).message}`)
    }
  }

  return (
    <section className="settings-section" aria-label="Logging">
      <label className="settings-row">
        <span className="settings-heading">How I log</span>
        {settings !== undefined && (
          <select
            className="entry-session-select settings-select"
            value={settings.loggingStyle}
            onChange={(e) => void save({ loggingStyle: e.target.value as LoggingStyle })}
          >
            {LOGGING_STYLE_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
      </label>
      {settings !== undefined && <p className="muted settings-note">{LOGGING_STYLE_TEXT[settings.loggingStyle].note}</p>}
      {settings !== undefined && usesWeekly(settings.loggingStyle, games ?? []) && (
        <label className="settings-row">
          <span>{settings.loggingStyle === 'weekly' ? 'Ask me on' : 'Weekly check-in on'}</span>
          <select
            className="entry-session-select settings-select"
            value={settings.weeklyDay}
            onChange={(e) => void save({ weeklyDay: Number(e.target.value) })}
          >
            {DAYS.map((name, day) => (
              <option key={name} value={day}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
