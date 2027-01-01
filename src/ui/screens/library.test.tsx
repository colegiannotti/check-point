// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { getAppData } from '../../data'
import type { Game, LifecycleStage } from '../../logic'
import App from '../App'

// The Library through the whole app (P4a.2).

const { repos } = getAppData()

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  await repos.settings.update({ pinnedGameId: null })
  window.location.hash = '#/library'
})
afterEach(cleanup)

const newGame = (title: string, stage: LifecycleStage, extra: Partial<Game> = {}) =>
  repos.games.create({
    title, coverArtUrl: null, stage, upNextPosition: null, releaseDate: null, dayOne: false, completionGoal: 'none',
    trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null, ...extra,
  })
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const button = (name: string | RegExp) => screen.findByRole('button', { name })
/** Opens a game's menu and waits until a tap there no longer counts as a double tap. */
async function openMenu(title: string) {
  fireEvent.click(await button(new RegExp(`^.?${title}`)))
  const menu = await screen.findByRole('dialog')
  await wait(420)
  return within(menu)
}
const stageOf = async (id: string) => (await repos.games.get(id))?.stage
const pinned = async () => (await repos.settings.get()).pinnedGameId

test('Home and Library link to each other; Settings has no tabs', async () => {
  window.location.hash = '#/'
  render(<App />)
  const tabs = within(await screen.findByRole('navigation', { name: 'Screens' }))
  expect(tabs.getByRole('link', { name: 'Library' }).getAttribute('href')).toBe('#/library')
  expect(tabs.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
  act(() => void (window.location.hash = '#/settings'))
  await screen.findByRole('heading', { name: 'Settings' })
  expect(screen.queryByRole('navigation', { name: 'Screens' })).toBeNull()
})

test('filters and searches the list', async () => {
  await newGame('Silksong', 'playing')
  await newGame('Soma', 'dropped')
  render(<App />)
  fireEvent.click(await button(/^Dropped/))
  expect(screen.queryByText('Silksong')).toBeNull()
  screen.getByText('Soma')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zelda' } })
  screen.getByText('No games here match “zelda”.')
})

test('a move from the menu saves, and Undo takes it back', async () => {
  const game = await newGame('Nioh 2', 'backlog')
  render(<App />)
  const menu = await openMenu('Nioh 2')
  fireEvent.click(menu.getByRole('button', { name: 'Up next' }))
  await screen.findByText('Moved to Up next')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await stageOf(game.id)).toBe('upNext')
  fireEvent.click(await button('Undo'))
  await waitFor(async () => expect(await stageOf(game.id)).toBe('backlog'))
})

test('the second tap of a double tap does nothing in the menu', async () => {
  const game = await newGame('Nioh 2', 'backlog')
  render(<App />)
  fireEvent.click(await button(/Nioh 2/))
  fireEvent.click(await button('Playing'))
  await wait(50)
  expect(await stageOf(game.id)).toBe('backlog')
})

test('marking a game endless changes the moves at once', async () => {
  const game = await newGame('Balatro', 'playing')
  render(<App />)
  const menu = await openMenu('Balatro')
  menu.getByRole('button', { name: 'Finished' })
  fireEvent.click(menu.getByRole('switch', { name: /Endless/ }))
  await menu.findByRole('button', { name: 'Retired' })
  expect(menu.queryByRole('button', { name: 'Finished' })).toBeNull()
  expect((await repos.games.get(game.id))?.endless).toBe(true)
})

test('playing a dropped game asks which save', async () => {
  const game = await newGame('Soma', 'backlog')
  await repos.games.startPlaying(game.id)
  await repos.games.drop(game.id)
  render(<App />)
  const menu = await openMenu('Soma')
  fireEvent.click(menu.getByRole('button', { name: 'Playing' }))
  await screen.findByRole('dialog', { name: 'Continue your old save?' })
  expect(await stageOf(game.id)).toBe('dropped')
  await wait(420)
  fireEvent.click(await button('Start over'))
  await screen.findByText('Moved to Playing')
  expect(await repos.playthroughs.listBy('gameId', game.id)).toHaveLength(2)
})

test("Home's Start playing asks the same for a queued game", async () => {
  const game = await newGame('Soma', 'backlog')
  await repos.games.startPlaying(game.id)
  await repos.games.drop(game.id)
  await repos.games.shelve(game.id, 'upNext')
  window.location.hash = '#/'
  render(<App />)
  fireEvent.click(await button('Start playing'))
  await screen.findByRole('dialog', { name: 'Continue your old save?' })
  await wait(420)
  fireEvent.click(await button('Continue'))
  await waitFor(async () => expect(await stageOf(game.id)).toBe('playing'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(await repos.playthroughs.listBy('gameId', game.id)).toMatchObject([{ endedAt: null, endedOn: null, outcome: null }])
})

test('holding a game pins it without opening the menu; Undo brings the old pin back', async () => {
  const old = await newGame('Silksong', 'playing')
  const game = await newGame('Nioh 2', 'playing')
  await repos.settings.update({ pinnedGameId: old.id })
  render(<App />)
  const row = await button(/Nioh 2/)
  fireEvent.pointerDown(row, { button: 0, clientX: 5, clientY: 5 })
  await wait(550)
  fireEvent.pointerUp(row)
  fireEvent.click(row)
  await screen.findByText('Pinned to Home')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await pinned()).toBe(game.id)
  fireEvent.click(await button('Undo'))
  await waitFor(async () => expect(await pinned()).toBe(old.id))
})

test('scrolling the list with a finger on a game pins nothing', async () => {
  await newGame('Nioh 2', 'playing')
  render(<App />)
  const row = await button(/Nioh 2/)
  fireEvent.pointerDown(row, { button: 0, clientX: 5, clientY: 5 })
  fireEvent.pointerMove(row, { clientX: 5, clientY: 40 })
  await wait(550)
  expect(await pinned()).toBeNull()
})

test('holding a finished game says why it stays unpinned', async () => {
  await newGame('Elden Ring', 'finished')
  render(<App />)
  const row = await button(/Elden Ring/)
  fireEvent.pointerDown(row, { button: 0, clientX: 5, clientY: 5 })
  await wait(550)
  await screen.findByText("This game has ended, so it can't be pinned")
  expect(await pinned()).toBeNull()
})

describe('dragging in Up next', () => {
  // happy-dom has no layout: give the rows one, 60 px each.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const index = this.tagName === 'LI' ? Array.from(this.parentElement!.children).indexOf(this) : 0
      return new DOMRect(0, 300 + index * 60, 300, 60)
    })
  })
  afterEach(() => void vi.restoreAllMocks())

  async function threeQueued() {
    const games = []
    for (const [i, title] of ['Hades', 'Nioh 2', 'Soma'].entries()) {
      games.push(await newGame(title, 'upNext', { upNextPosition: i + 1 }))
    }
    render(<App />)
    return games
  }
  const order = () => screen.getAllByRole('button', { name: /^Reorder / }).map((b) => b.getAttribute('aria-label')!.slice(8))
  const finger = (clientY: number) => ({ button: 0, pointerId: 1, clientX: 5, clientY })

  test('saves the new order on letting go; Undo puts it back', async () => {
    const [hades] = await threeQueued()
    const handle = await button('Reorder Hades')
    fireEvent.pointerDown(handle, finger(330))
    fireEvent.pointerMove(handle, finger(450))
    expect(order()).toEqual(['Hades', 'Nioh 2', 'Soma'])
    expect((await repos.games.get(hades.id))?.upNextPosition).toBe(1)
    fireEvent.pointerUp(handle, finger(450))
    await screen.findByText('Now #3 in Up next')
    await waitFor(() => expect(order()).toEqual(['Nioh 2', 'Soma', 'Hades']))
    // Nothing is still drawn away from its place.
    expect(document.querySelector('[data-dragging]')).toBeNull()
    fireEvent.click(await button('Undo'))
    await waitFor(() => expect(order()).toEqual(['Hades', 'Nioh 2', 'Soma']))
    expect(document.querySelector('[data-dragging]')).toBeNull()
  })

  test('a touch the phone takes away saves nothing', async () => {
    const [hades] = await threeQueued()
    const handle = await button('Reorder Hades')
    for (const end of ['pointerCancel', 'touchEnd'] as const) {
      fireEvent.pointerDown(handle, finger(330))
      fireEvent.pointerMove(handle, finger(450))
      expect(document.querySelector('[data-dragging]')).not.toBeNull()
      fireEvent[end](handle, { pointerId: 1 })
      expect(document.querySelector('[data-dragging]')).toBeNull()
      fireEvent.pointerUp(handle, finger(450))
    }
    await wait(50)
    expect((await repos.games.get(hades.id))?.upNextPosition).toBe(1)
  })

  test('holding the handle pins nothing and opens nothing', async () => {
    await threeQueued()
    const handle = await button('Reorder Hades')
    fireEvent.pointerDown(handle, finger(330))
    await wait(550)
    fireEvent.pointerUp(handle, finger(330))
    fireEvent.click(handle)
    expect(await pinned()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('the arrow keys move a game too', async () => {
    await threeQueued()
    fireEvent.keyDown(await button('Reorder Soma'), { key: 'ArrowUp' })
    await waitFor(() => expect(order()).toEqual(['Hades', 'Soma', 'Nioh 2']))
  })
})
