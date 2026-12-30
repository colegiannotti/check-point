// The app's own automatic backup (P2.21), and when it looks for work.
//
// "Every day at 6" isn't possible: iOS doesn't let a closed web app run. It
// isn't needed either, because a closed app has nothing new to back up.

import { useSyncExternalStore } from 'react'
import { createAutoBackup, createDropbox, getAppData, type AutoBackup, type AutoBackupStatus } from '../data'

/** The Checkpoint app at Dropbox (dropbox.com/developers/apps). A public name, not a secret: see src/data/dropbox.ts. */
const DROPBOX_APP_KEY = 'kz7bwtpml8w8onq'

/** null when the feature is switched off (src/logic/autoBackupPolicy.ts). */
export const appAutoBackup: AutoBackup | null =
  __AUTO_BACKUP__ === null
    ? null
    : createAutoBackup({
        db: getAppData().db,
        dropbox: createDropbox({ appKey: DROPBOX_APP_KEY }),
        target: __AUTO_BACKUP__,
        appVersion: __APP_VERSION__,
      })

/** Returns the function that stops it. */
export function startAutoBackup(backup: AutoBackup | null = appAutoBackup): () => void {
  if (backup === null) return () => {}
  const look = () => void backup.run()
  const stopWatching = backup.watchJournal()
  // Leaving counts too: a change made in the last few seconds is still waiting
  // then. iOS may cut that upload short; coming back catches up.
  document.addEventListener('visibilitychange', look)
  window.addEventListener('online', look)
  look()
  return () => {
    stopWatching()
    document.removeEventListener('visibilitychange', look)
    window.removeEventListener('online', look)
  }
}

export function useAutoBackup(backup: AutoBackup): AutoBackupStatus {
  return useSyncExternalStore(backup.subscribe, backup.get)
}
