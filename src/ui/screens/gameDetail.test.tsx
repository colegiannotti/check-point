// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import type { NewGameInput } from '../../logic'
import App from '../App'

// A game's page through the whole app (P4a.5).

const { repos } = getAppData()

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  await repos.settings.update({ pinnedGameId: null, loggingStyle: 'startEnd' })
})
afterEach(cleanup)

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const game = (id: string) => repos.games.get(id)
/** Adds a game, opens its page, and waits until a tap there no longer counts as a double tap. */
async function openGame(extra: Partial<NewGameInput> = {}) {
  const { gameId } = await repos.games.add({ title: 'Nioh 2', platform: 'PS5', stage: 'backlog', releaseDate: null, endless: false, ...extra })
  await showPage(gameId)
  return gameId
}
async function showPage(gameId: string) {
  window.location.hash = `#/game/${gameId}`
  render(<App />)
  await button(/^Stage:/)
  await wait(420)
}
async function openMoves() {
  fireEvent.click(await button(/^Stage:/))
  const menu = within(await screen.findByRole('dialog'))
  await wait(420)
  return menu
}

test('a move saves, and Undo takes it back', async () => {
  const id = await openGame()
  const menu = await openMoves()
  fireEvent.click(menu.getByRole('button', { name: 'Up next' }))
  await screen.findByText('Moved to Up next')
  expect(screen.queryByRole('dialog')).toBeNull()
  await button('Stage: Up next. Move it')
  expect((await game(id))?.stage).toBe('upNext')
  await wait(420)
  fireEvent.click(await button('Undo'))
  await waitFor(async () => expect((await game(id))?.stage).toBe('backlog'))
})

test('the second tap of a double tap does nothing, on the page and in the pop-up', async () => {
  const id = await openGame()
  cleanup()
  render(<App />)
  fireEvent.click(await screen.findByRole('switch', { name: /Endless/ }))
  await wait(420)
  fireEvent.click(await button(/^Stage:/))
  fireEvent.click(await button('Playing'))
  await wait(50)
  expect(await game(id)).toMatchObject({ endless: false, stage: 'backlog' })
})

test('marking a game endless changes the moves', async () => {
  const id = await openGame({ stage: 'playing' })
  fireEvent.click(screen.getByRole('switch', { name: /Endless/ }))
  await waitFor(async () => expect((await game(id))?.endless).toBe(true))
  const menu = await openMoves()
  menu.getByRole('button', { name: 'Retired' })
  expect(menu.queryByRole('button', { name: 'Finished' })).toBeNull()
})

test('playing a dropped game asks which save', async () => {
  const id = await openGame({ stage: 'dropped' })
  fireEvent.click((await openMoves()).getByRole('button', { name: 'Playing' }))
  await screen.findByRole('dialog', { name: 'Continue your old save?' })
  expect((await game(id))?.stage).toBe('dropped')
  await wait(420)
  fireEvent.click(await button('Start over'))
  await screen.findByText('Moved to Playing')
  expect(await repos.playthroughs.listBy('gameId', id)).toHaveLength(2)
})

test('the pin switch pins it to Home, with Undo', async () => {
  const id = await openGame()
  fireEvent.click(screen.getByRole('switch', { name: /Pin to Home/ }))
  await screen.findByText('Pinned to Home')
  expect((await repos.settings.get()).pinnedGameId).toBe(id)
  await waitFor(() => expect(screen.getByRole('switch', { name: /Pin to Home/ }).getAttribute('aria-checked')).toBe('true'))
  fireEvent.click(await button('Undo'))
  await waitFor(async () => expect((await repos.settings.get()).pinnedGameId).toBeNull())
})

test('how I log it: its own choice, or the same as Settings', async () => {
  await repos.settings.update({ loggingStyle: 'weekly' })
  const id = await openGame({ stage: 'playing' })
  const picker = screen.getByRole<HTMLSelectElement>('combobox', { name: 'How I log' })
  expect(picker.value).toBe('')
  screen.getByText('Settings says: Once a week')
  fireEvent.change(picker, { target: { value: 'onStop' } })
  await waitFor(async () => expect((await game(id))?.loggingStyle).toBe('onStop'))
  await screen.findByText(/One Checkpoint button/)
  act(() => void (window.location.hash = '#/'))
  await button(/Checkpoint/) // Home follows the game's choice

  act(() => void (window.location.hash = `#/game/${id}`))
  fireEvent.change(await screen.findByRole('combobox', { name: 'How I log' }), { target: { value: '' } })
  await waitFor(async () => expect((await game(id))?.loggingStyle).toBeNull())
})

test('a game I already played shows what I know about it, and nothing to log', async () => {
  await openGame({ title: 'Ico', stage: 'finished', past: { endedOn: '2009-08', minutes: 540, tier: 'A', reviewText: 'Lovely.\nShort.' } })
  expect(screen.getAllByText('9h 0m')).toHaveLength(2) // the total, and the hours I typed
  screen.getByText('Ended Aug 2009')
  screen.getByText('A')
  screen.getByText(/Lovely\./)
  expect(screen.queryByText(/Last played/)).toBeNull()
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.queryByRole('switch', { name: /Pin/ })).toBeNull()
})

test("Home's title opens the page", async () => {
  const { gameId } = await repos.games.add({ title: 'Tunic', platform: null, stage: 'playing', releaseDate: null, endless: false })
  window.location.hash = '#/'
  render(<App />)
  expect((await screen.findByRole('link', { name: 'Tunic' })).getAttribute('href')).toBe(`#/game/${gameId}`)
})

test('deleting it from Edit goes past its page, back to the Library', async () => {
  const { gameId } = await repos.games.add({ title: 'Tunic', platform: null, stage: 'backlog', releaseDate: null, endless: false })
  window.location.hash = '#/library'
  render(<App />)
  await screen.findByRole('heading', { name: 'Library' })
  // Steps as a real browser makes them: happy-dom copies the state onto a new one.
  for (const hash of [`#/game/${gameId}`, `#/edit-game/${gameId}`]) {
    act(() => {
      history.pushState(null, '', hash)
      window.dispatchEvent(new Event('hashchange'))
    })
  }
  fireEvent.click(await button('Delete game'))
  await screen.findByText('Deleted Tunic')
  await screen.findByRole('heading', { name: 'Library' })
  expect(await game(gameId)).toBeUndefined()
})

test('a game that is gone says so', async () => {
  window.location.hash = '#/game/nope'
  render(<App />)
  await screen.findByText(/was deleted or doesn't exist/)
  expect(screen.getByRole('link', { name: 'Back to Library' }).getAttribute('href')).toBe('#/library')
})
