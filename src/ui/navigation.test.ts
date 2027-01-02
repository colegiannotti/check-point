import { expect, test } from 'vitest'
import { createNavigator, type NavigatorWindow } from './navigation'

const noScroll = () => ({ scrollTop: 0 })

/**
 * A browser window as far as history goes. happy-dom can't stand in here: it
 * copies history.state onto a new step, where real browsers start with null.
 */
function fakeWindow(hash: string) {
  let steps: { hash: string; state: unknown }[] = [{ hash, state: null }]
  let at = 0
  const listeners: (() => void)[] = []
  const changed = () => listeners.forEach((l) => l())
  const win: NavigatorWindow = {
    history: {
      get state() {
        return steps[at].state
      },
      replaceState: (state, _unused, url) => {
        steps[at] = { hash: url ?? steps[at].hash, state }
      },
      go: (delta) => {
        if (at + delta < 0) return
        // Real browsers go back a moment later, not at once.
        queueMicrotask(() => {
          at += delta
          changed()
        })
      },
    },
    addEventListener: (_type, listener) => void listeners.push(listener),
    dispatchEvent: () => {
      changed()
      return true
    },
  }
  return {
    win,
    tapLink: (to: string) => {
      steps = [...steps.slice(0, at + 1), { hash: to, state: null }]
      at++
      changed()
    },
    hashes: () => steps.map((s) => s.hash),
    current: () => steps[at].hash,
    reload: () => createNavigator(win, noScroll),
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve))

test('back returns to the step before instead of adding one', async () => {
  const w = fakeWindow('#/')
  const nav = createNavigator(w.win, noScroll)
  w.tapLink('#/entry')
  nav.goBack()
  await settle()
  expect(w.current()).toBe('#/')
  expect(w.hashes()).toEqual(['#/', '#/entry']) // nothing added
})

test('opened straight on a screen, back becomes Home, with no step to that screen left behind', async () => {
  const w = fakeWindow('#/entry')
  createNavigator(w.win, noScroll).goBack()
  await settle()
  expect(w.hashes()).toEqual(['#/'])
})

test('still knows there is a step before after a reload', async () => {
  const w = fakeWindow('#/')
  createNavigator(w.win, noScroll)
  w.tapLink('#/entry')
  w.reload().goBack()
  await settle()
  expect(w.current()).toBe('#/')
  expect(w.hashes()).toHaveLength(2)
})

test('a double tap goes back once', async () => {
  const w = fakeWindow('#/')
  const nav = createNavigator(w.win, noScroll)
  w.tapLink('#/settings')
  w.tapLink('#/entry')
  nav.goBack()
  nav.goBack()
  await settle()
  expect(w.current()).toBe('#/settings')
  nav.goBack()
  await settle()
  expect(w.current()).toBe('#/')
})

test('can skip the screen in between: after deleting a game, its page is gone too', async () => {
  const w = fakeWindow('#/library')
  const nav = createNavigator(w.win, noScroll)
  w.tapLink('#/game/g')
  w.tapLink('#/edit-game/g')
  nav.goBack(2)
  await settle()
  expect(w.current()).toBe('#/library')
  expect(w.hashes()).toHaveLength(3)
})

test('with fewer steps behind it than it has to go, back becomes Home', async () => {
  const w = fakeWindow('#/game/g')
  const nav = createNavigator(w.win, noScroll)
  w.tapLink('#/edit-game/g')
  nav.goBack(2)
  await settle()
  expect(w.current()).toBe('#/')
})

test('a long list comes back where I left it, but opens at the top the first time', async () => {
  const w = fakeWindow('#/')
  // Another screen can scroll another box: the page here, the middle part there.
  let box = { scrollTop: 0 }
  const nav = createNavigator(w.win, () => box)
  w.tapLink('#/notes/g')
  box.scrollTop = 900
  nav.keepScroll()
  w.tapLink('#/entry/e')
  box = { scrollTop: 0 }
  nav.restoreScroll() // a new step has nothing kept
  expect(box.scrollTop).toBe(0)
  nav.goBack()
  await settle()
  nav.restoreScroll()
  expect(box.scrollTop).toBe(900)
  expect(nav.keptView()).toBeUndefined()
  nav.goBack()
  await settle()
  expect(w.current()).toBe('#/') // the step count survived
})

test('a filtered list comes back filtered, but not when I open it anew', async () => {
  const w = fakeWindow('#/library')
  const nav = createNavigator(w.win, noScroll)
  nav.keepScroll({ filter: 'finished' })
  w.tapLink('#/edit-game/g')
  expect(nav.keptView()).toBeUndefined()
  nav.goBack()
  await settle()
  expect(nav.keptView()).toEqual({ filter: 'finished' })
})
