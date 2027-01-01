// Screen addresses for the app's own small hash router.
//
// Addresses live after the '#' (e.g. '#/settings'). The browser never sends
// that part to the server, so the static host needs no "serve index.html for
// every path" rule, and a refresh or the home-screen app can't land on a 404.
// Unknown addresses fall back to Home rather than an error page.
//
// Some addresses carry a record, so a reload stays on it: '#/entry/<entry id>'
// edits that entry (plain '#/entry' is New Entry), '#/notes/<game id>' lists
// that game's notes, and '#/start/<session id>'
// and '#/stop/<session id>' are the screens after Start and End.
// '#/game/<game id>' is a game's own page, '#/edit-game/<game id>' edits it.
// '#/checkpoint/<playthrough id>' logs a game once I've stopped.
// '#/add-game' starts on Backlog, '#/add-game/up-next' (from Home) on Up next.

import type { AddStage } from './addGame'
import type { Id } from './types'

export const SCREENS = ['home', 'library', 'entry', 'settings', 'achievements', 'weekly'] as const
export type Screen = (typeof SCREENS)[number]

/** The screens above need nothing but their name; the others also need a record's id, or a stage to start on. */
export type Route =
  | { screen: Screen }
  | { screen: 'addGame'; stage: Extract<AddStage, 'backlog' | 'upNext'> }
  | { screen: 'editEntry'; entryId: Id }
  | { screen: 'game' | 'editGame'; gameId: Id }
  | { screen: 'notes'; gameId: Id }
  | { screen: 'startClock' | 'stop'; sessionId: Id }
  | { screen: 'checkpoint'; playthroughId: Id }

const PATHS: Record<Screen, string> = {
  home: '',
  library: 'library',
  entry: 'entry',
  settings: 'settings',
  achievements: 'achievements',
  weekly: 'weekly',
}

/** Reads a location hash ('', '#', '#/entry', ...) into a route. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/^\/+|\/+$/g, '')
  const [, kind, id] = /^(entry|game|edit-game|notes|start|stop|checkpoint)\/([^/]+)$/i.exec(path) ?? []
  if (id !== undefined) {
    if (kind.toLowerCase() === 'entry') return { screen: 'editEntry', entryId: id }
    if (kind.toLowerCase() === 'game') return { screen: 'game', gameId: id }
    if (kind.toLowerCase() === 'edit-game') return { screen: 'editGame', gameId: id }
    if (kind.toLowerCase() === 'notes') return { screen: 'notes', gameId: id }
    if (kind.toLowerCase() === 'checkpoint') return { screen: 'checkpoint', playthroughId: id }
    return { screen: kind.toLowerCase() === 'stop' ? 'stop' : 'startClock', sessionId: id }
  }
  if (path.toLowerCase() === 'add-game') return { screen: 'addGame', stage: 'backlog' }
  if (path.toLowerCase() === 'add-game/up-next') return { screen: 'addGame', stage: 'upNext' }
  const screen = SCREENS.find((s) => PATHS[s] === path.toLowerCase())
  return { screen: screen ?? 'home' }
}

/** Writes a route as a location hash, for links and navigation. */
export function routeHash(route: Route): string {
  if (route.screen === 'addGame') return route.stage === 'upNext' ? '#/add-game/up-next' : '#/add-game'
  if (route.screen === 'editEntry') return `#/${PATHS.entry}/${route.entryId}`
  if (route.screen === 'game') return `#/game/${route.gameId}`
  if (route.screen === 'editGame') return `#/edit-game/${route.gameId}`
  if (route.screen === 'notes') return `#/notes/${route.gameId}`
  if (route.screen === 'startClock') return `#/start/${route.sessionId}`
  if (route.screen === 'stop') return `#/stop/${route.sessionId}`
  if (route.screen === 'checkpoint') return `#/checkpoint/${route.playthroughId}`
  return `#/${PATHS[route.screen]}`
}
