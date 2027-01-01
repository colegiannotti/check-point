import { useState } from 'react'
import { getAppData } from '../../data'
import type { LoggingStyle } from '../../logic'
import { useLiveData } from '../useLiveData'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const STYLES: Record<LoggingStyle, { label: string; note: string }> = {
  startEnd: { label: 'Start and End', note: 'Tap Start when you play and End when you stop.' },
  onStop: { label: 'Only when I stop', note: 'One Checkpoint button for when you’ve stopped. No timer, and no questions about old sessions.' },
  weekly: { label: 'Once a week', note: 'One list of the games you’re playing. Type what each in-game clock says, and the app works out how much you played.' },
}

// The ways to log (P2.19, P2.22): saved as soon as one is picked. It goes for
// every game until a game can have its own choice (P4a.5).
export function LoggingStyleSection() {
  const { repos } = getAppData()
  const settings = useLiveData(() => repos.settings.get(), [repos])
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
            {Object.entries(STYLES).map(([style, { label }]) => (
              <option key={style} value={style}>
                {label}
              </option>
            ))}
          </select>
        )}
      </label>
      {settings !== undefined && <p className="muted settings-note">{STYLES[settings.loggingStyle].note}</p>}
      {settings?.loggingStyle === 'weekly' && (
        <label className="settings-row">
          <span>Ask me on</span>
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
