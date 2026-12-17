// Live queries: run a read, then run it again whenever the records it read change.
//
// Dexie's liveQuery tracks which tables and keys the query touched and re-runs
// it after any write that affects them (in this tab or another). This wrapper
// keeps Dexie inside src/data: the UI hook (src/ui/useLiveData.ts) only sees
// subscribe/unsubscribe.

import { liveQuery } from 'dexie'

export interface Watched<T> {
  /**
   * Calls onValue with the first result, then with each new result after a
   * relevant change. onError gets a failed read. Returns the function that stops it.
   */
  subscribe(onValue: (value: T) => void, onError?: (error: unknown) => void): () => void
}

/** Watch a read built from repos calls, e.g. `watch(() => repos.games.list())`. */
export function watch<T>(query: () => Promise<T>): Watched<T> {
  return {
    subscribe(onValue, onError) {
      const subscription = liveQuery(query).subscribe({
        next: onValue,
        error: (error: unknown) => (onError ?? console.error)(error),
      })
      return () => subscription.unsubscribe()
    },
  }
}
