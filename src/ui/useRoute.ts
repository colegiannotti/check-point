import { useSyncExternalStore } from 'react'
import { parseRoute, type Route } from '../logic'

// The current screen, read from the address after '#'. Links are plain
// <a href={routeHash(...)}>; the browser updates the hash, fires 'hashchange',
// and every component using this hook re-renders with the new route. Back and
// forward (and the iOS edge swipe in Safari) work for free.

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function getHash() {
  return window.location.hash
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash)
  return parseRoute(hash)
}
