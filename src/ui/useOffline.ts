import { useSyncExternalStore } from 'react'
import type { Offline, OfflineState } from './offline'

/** Whether the app works offline and a new version is ready; re-renders when that changes. */
export function useOffline(offline: Offline): OfflineState {
  return useSyncExternalStore(offline.subscribe, offline.get)
}
