// Going back (P2.15). A link to Home would add a step to the browser's
// history, so going back from Home would reopen the form I just left. goBack()
// takes the real step back when this app made one, and otherwise (the app was
// opened straight on that screen) turns the current step into Home.
//
// history.length can't tell the two apart: it counts other sites too. So each
// step carries its number in history.state, which also survives a reload.
//
// A step can keep its scroll position there too. The browser restores it by
// itself, but at once, before a list has been read from the database and is
// long enough to scroll.

import { routeHash } from '../logic'
import { pageScroller } from './pageScroller'

/** The parts of `window` used here, so tests can pass a stand-in. */
export interface NavigatorWindow {
  history: { readonly state: unknown; replaceState(state: unknown, unused: string, url?: string): void; go(delta: number): void }
  addEventListener(type: 'hashchange', listener: () => void): void
  dispatchEvent(event: Event): boolean
}

export interface Navigator {
  /** Back one step, or `steps` when the screen in between is gone too. Home when there aren't that many. */
  goBack(steps?: number): void
  /** Keep how far this screen is scrolled, for when I come back to it, and what it showed (`view`). */
  keepScroll(view?: unknown): void
  /** Scroll back to where I left this screen. A screen opened anew stays at the top. */
  restoreScroll(): void
  /** The `view` kept for this screen, if I came back to it. */
  keptView(): unknown
}

export function createNavigator(win: NavigatorWindow, scroller: () => { scrollTop: number }): Navigator {
  let step = 0
  let goingBack = false

  function readStep() {
    goingBack = false
    const known = (win.history.state as { step?: unknown } | null)?.step
    if (typeof known === 'number') {
      step = known
      return
    }
    // A step without a number is new: a link was tapped.
    step += 1
    win.history.replaceState({ step }, '')
  }

  if (win.history.state === null) win.history.replaceState({ step: 0 }, '')
  readStep()
  win.addEventListener('hashchange', readStep)

  return {
    goBack(steps = 1) {
      // The browser goes back a moment later; a second tap until then would go too far.
      if (goingBack) return
      if (step >= steps) {
        goingBack = true
        win.history.go(-steps)
      } else {
        win.history.replaceState({ step: 0 }, '', routeHash({ screen: 'home' }))
        win.dispatchEvent(new Event('hashchange')) // replaceState doesn't send one
      }
    },
    keepScroll(view) {
      win.history.replaceState({ step, scrollTop: scroller().scrollTop, view }, '')
    },
    restoreScroll() {
      const kept = (win.history.state as { scrollTop?: unknown } | null)?.scrollTop
      if (typeof kept === 'number') scroller().scrollTop = kept
    },
    keptView: () => (win.history.state as { view?: unknown } | null)?.view,
  }
}

let navigator: Navigator | undefined

/** Starts counting steps. App calls it before the first screen shows. */
export function startNavigation(): Navigator {
  navigator ??= createNavigator(window, pageScroller)
  return navigator
}

/** Back one step (or more), or Home when there is nothing to go back to. */
export function goBack(steps?: number): void {
  startNavigation().goBack(steps)
}
