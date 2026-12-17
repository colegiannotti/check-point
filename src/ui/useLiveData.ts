// useLiveData: read data for a screen and re-render when it changes.
//
//   const games = useLiveData(() => repos.games.list(), [])
//
// Returns undefined until the first read finishes (show a loading state), then
// the latest result. Any write that touches what the query read (adding an
// entry, ending a session, an Undo) re-runs it and re-renders the component.
// Under the hood: src/data's watch() (Dexie liveQuery), so UI never imports Dexie.
//
// deps works like useEffect's: list every value the query uses that can change
// between renders (e.g. a game id), so the watch restarts when it changes.
//
// A failed read is thrown during render so it surfaces as an error instead of
// an endless "loading".

import { useEffect, useState, type DependencyList } from 'react'
import { watch } from '../data'

/** A result, tagged with the deps it was read for. */
type LiveState<T> = { deps: DependencyList; value?: T; error?: unknown; failed: boolean }

const sameDeps = (a: DependencyList, b: DependencyList) =>
  a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

export function useLiveData<T>(query: () => Promise<T>, deps: DependencyList): T | undefined {
  const [state, setState] = useState<LiveState<T> | null>(null)

  useEffect(() => {
    return watch(query).subscribe(
      (value) => setState({ deps, value, failed: false }),
      (error) => setState({ deps, error, failed: true }),
    )
    // The caller's deps decide when the watch restarts (same contract as useEffect).
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  // A result read for older deps (e.g. the previous game) counts as still loading.
  if (state === null || !sameDeps(state.deps, deps)) return undefined
  if (state.failed) throw state.error
  return state.value
}
