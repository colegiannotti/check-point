// The app's side of working offline (P2.12): has the phone got its copy of the
// app's files, and is a new version waiting? The copying itself is done by the
// service worker, offline/sw.js.
//
// A new version downloads next to the running one and then waits. It takes over
// when the app has been fully closed, or when I tap Reload. Nothing here reloads
// by itself.

export interface OfflineState {
  /** off = this browser or build doesn't do it (npm run dev). missing = the download failed. */
  copy: 'off' | 'gettingReady' | 'ready' | 'missing'
  /** A new version is completely downloaded and waiting. */
  updateReady: boolean
}

export interface Offline {
  /** The same object until something changes. */
  get(): OfflineState
  /** Calls back after every change. Returns the function that stops it. */
  subscribe(listener: () => void): () => void
  /** Makes the first copy, or looks for a new version. Never fails: no internet just means no news. */
  check(): Promise<void>
  /** Switches to the waiting version and reloads. */
  applyUpdate(): void
}

interface Browser {
  container: Pick<ServiceWorkerContainer, 'register'> | undefined
  reload: () => void
}

export function createOffline({ container, reload }: Browser): Offline {
  let state: OfflineState = { copy: 'off', updateReady: false }
  let registration: ServiceWorkerRegistration | null = null
  const listeners = new Set<() => void>()

  function set(next: OfflineState) {
    if (next.copy === state.copy && next.updateReady === state.updateReady) return
    state = next
    for (const listener of listeners) listener()
  }

  // Reads where the browser is now, rather than following each event, so a
  // missed event can't leave this wrong for long.
  function look() {
    const active = registration?.active ?? null
    const next = registration?.installing ?? registration?.waiting ?? null
    // Adding the same listener twice counts once.
    next?.addEventListener('statechange', look)
    set({
      copy: active !== null ? 'ready' : next !== null ? 'gettingReady' : 'missing',
      // With no version running yet, a waiting one is simply the first.
      updateReady: active !== null && registration?.waiting != null,
    })
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    async check() {
      if (container === undefined) return
      try {
        // Returns the existing one if there is one. After a failed first
        // download there is none, so this starts over.
        registration = await container.register('/sw.js')
        registration.addEventListener('updatefound', look)
        look()
        if (registration.active !== null) await registration.update()
      } catch {
        // No internet, most likely. What's on the phone still works.
      }
      look()
    },
    applyUpdate() {
      const next = registration?.waiting
      if (next == null) return
      next.addEventListener('statechange', () => {
        if (registration?.active === next) reload()
      }, { once: true })
      next.postMessage('take-over')
    },
  }
}

/** The app's own one. Stays off until startOffline. */
export const appOffline = createOffline({
  container: globalThis.navigator?.serviceWorker,
  reload: () => window.location.reload(),
})

/** Checks now, and whenever the app comes back: iOS can keep it in memory for days without a fresh launch. */
export function startOffline() {
  void appOffline.check()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void appOffline.check()
  })
}
