// Screen addresses for the app's own small hash router.
//
// Addresses live after the '#' (e.g. '#/settings'). The browser never sends
// that part to the server, so the static host needs no "serve index.html for
// every path" rule, and a refresh or the home-screen app can't land on a 404.
// Unknown addresses fall back to Home rather than an error page.

export const SCREENS = ['home', 'entry', 'settings', 'addGame', 'achievements'] as const
export type Screen = (typeof SCREENS)[number]

export type Route = { screen: Screen }

const PATHS: Record<Screen, string> = {
  home: '',
  entry: 'entry',
  settings: 'settings',
  addGame: 'add-game',
  achievements: 'achievements',
}

/** Reads a location hash ('', '#', '#/entry', ...) into a route. */
export function parseRoute(hash: string): Route {
  const path = hash
    .replace(/^#/, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()
  const screen = SCREENS.find((s) => PATHS[s] === path)
  return { screen: screen ?? 'home' }
}

/** Writes a route as a location hash, for links and navigation. */
export function routeHash(route: Route): string {
  return `#/${PATHS[route.screen]}`
}
