// Screen addresses for the app's own small hash router.
//
// Addresses live after the '#' (e.g. '#/settings'). The browser never sends
// that part to the server, so the static host needs no "serve index.html for
// every path" rule, and a refresh or the home-screen app can't land on a 404.
// Unknown addresses fall back to Home rather than an error page.
//
// One address carries a record: '#/entry/<entry id>' edits that entry, so a
// reload stays on it. Plain '#/entry' is New Entry.

import type { Id } from './types'

export const SCREENS = ['home', 'entry', 'settings', 'addGame', 'achievements', 'startSession', 'endSession'] as const
export type Screen = (typeof SCREENS)[number]

/** The screens above need nothing but their name; Edit Entry also needs the entry's id. */
export type Route = { screen: Screen } | { screen: 'editEntry'; entryId: Id }

const PATHS: Record<Screen, string> = {
  home: '',
  entry: 'entry',
  settings: 'settings',
  addGame: 'add-game',
  achievements: 'achievements',
  startSession: 'start-session',
  endSession: 'end-session',
}

/** Reads a location hash ('', '#', '#/entry', ...) into a route. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/^\/+|\/+$/g, '')
  const entryId = /^entry\/([^/]+)$/i.exec(path)?.[1]
  if (entryId !== undefined) return { screen: 'editEntry', entryId }
  const screen = SCREENS.find((s) => PATHS[s] === path.toLowerCase())
  return { screen: screen ?? 'home' }
}

/** Writes a route as a location hash, for links and navigation. */
export function routeHash(route: Route): string {
  if (route.screen === 'editEntry') return `#/${PATHS.entry}/${route.entryId}`
  return `#/${PATHS[route.screen]}`
}
