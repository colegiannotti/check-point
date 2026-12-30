import type { AutoBackup } from '../../data'
import { backupWarning, routeHash, type Timestamp } from '../../logic'
import { useAutoBackup } from '../autoBackup'

// The row on Home when the automatic backup needs me (P2.21). Not while one is
// running: that one may well clear it.
export function AutoBackupRow({ backup, now }: { backup: AutoBackup; now: Timestamp }) {
  const status = useAutoBackup(backup)
  const warning = status.running ? null : backupWarning(status, now)
  if (warning === null) return null
  return (
    <div className="update-row">
      <span>{warning}</span>
      <a className="btn-secondary btn-link" href={routeHash({ screen: 'settings' })}>
        Settings
      </a>
    </div>
  )
}
