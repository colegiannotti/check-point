// Going back (P2.15). A link to Home would add a step to the browser's
// history, so going back from Home would reopen the form I just left. goBack()
// takes the real step back when this app made one, and otherwise (the app was
// opened straight on that screen) turns the current step into Home.
//
// history.length can't tell the two apart: it counts other sites too. So each
// step carries its number in history.state, which also survives a reload.

import { routeHash } from '../logic'

/** The parts of `window` used here, so tests can pass a stand-in. */
export interface NavigatorWindow {
  history: { readonly state: unknown; replaceState(state: unknown, unused: string, url?: string): void; back(): void }
  addEventListener(type: 'hashchange', listener: () => void): void
  dispatchEvent(event: Event): boolean
}

export interface Navigator {
  goBack(): void
}

export function createNavigator(win: NavigatorWindow): Navigator {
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
    goBack() {
      // The browser goes back a moment later; a second tap until then would go too far.
      if (goingBack) return
      if (step > 0) {
        goingBack = true
        win.history.back()
      } else {
        win.history.replaceState({ step: 0 }, '', routeHash({ screen: 'home' }))
        win.dispatchEvent(new Event('hashchange')) // replaceState doesn't send one
      }
    },
  }
}

let navigator: Navigator | undefined

/** Starts counting steps. App calls it before the first screen shows. */
export function startNavigation(): Navigator {
  navigator ??= createNavigator(window)
  return navigator
}

/** Back one step, or Home when there is nothing to go back to. */
export function goBack(): void {
  startNavigation().goBack()
}
