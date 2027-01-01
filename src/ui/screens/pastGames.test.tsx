// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

// Games I already played, and editing and deleting a saved game, through the whole app (P4a.11).

const { repos, drafts } = getAppData()
const tunic = { title: 'Tunic', platform: 'PS5', stage: 'backlog', releaseDate: null, endless: false } as const
const ico = { ...tunic, title: 'Ico', stage: 'finished', past: { endedOn: '2009', minutes: 540, tier: null, reviewText: '' } } as const

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  drafts.setAddGame(null)
  window.location.hash = '#/library'
})
afterEach(cleanup)

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const type = async (label: string | RegExp, value: string) => fireEvent.change(await screen.findByLabelText(label), { target: { value } })
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const open = (hash: string) => act(() => void (window.location.hash = hash))
const value = async (label: string | RegExp) => (await screen.findByLabelText<HTMLInputElement>(label)).value
const only = async () => {
  const [game, ...more] = await repos.games.list()
  expect(more).toEqual([])
  return game
}

test('Already played: every field saves, and the emptied form stays for the next game', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Ico')
  await tap('Already played')
  await tap('Dropped')
  await type('Platform', 'PS2')
  await type('Year', '2009')
  await type('Month', '8')
  await type('Hours played', '9.5')
  await tap('A')
  await type(/^Review/, 'Lovely.')
  await tap('Add game')
  await screen.findByText('Added Ico to Dropped')
  expect(await only()).toMatchObject({ title: 'Ico', stage: 'dropped', tier: 'A', reviewText: 'Lovely.' })
  expect(await repos.playthroughs.list()).toMatchObject([{ platform: 'PS2', startedAt: null, endedOn: '2009-08', outcome: 'dropped' }])

  expect(await value('Title')).toBe('')
  expect(await value('Hours played')).toBe('')
  await type('Title', 'Okami') // a title and how it ended are enough
  await wait(420) // a tap right away would count as a double tap
  await tap('Add game')
  await screen.findByText('Added Okami to Finished')
  open('#/library')
  expect((await screen.findByRole('button', { name: /Ico/ })).textContent).toMatch(/PS2 · 9h 30m/)
  await screen.findByRole('button', { name: /Okami/ })
})

test('Undo takes a past game away again and brings back what I typed', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Ico')
  await tap('Already played')
  await type('Hours played', '9')
  await tap('Add game')
  await screen.findByText('Added Ico to Finished')
  await tap('Undo')
  await waitFor(async () => expect(await repos.games.list()).toEqual([]))
  expect(await value('Title')).toBe('Ico')
  expect(await value('Hours played')).toBe('9')
})

test('an endless game I already played can only be retired', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Mobile Legends')
  await tap('Already played')
  fireEvent.click(screen.getByRole('switch', { name: /Endless/ }))
  expect(within(screen.getByRole('group', { name: 'How it ended' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Retired'])
  await tap('Add game')
  await screen.findByText('Added Mobile Legends to Retired')
  expect(await only()).toMatchObject({ stage: 'dropped', endless: true })
})

test('an end that is still to come is refused', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Ico')
  await tap('Already played')
  await type('Year', '2099')
  await tap('Add game')
  expect((await screen.findByRole('alert')).textContent).toBe('That end date is still to come.')
  expect(await repos.games.list()).toEqual([])
})

test('a waiting game: the menu opens Edit, which changes title, platform and release date and asks nothing about its end', async () => {
  const { gameId } = await repos.games.add(tunic)
  render(<App />)
  await tap(/Tunic/)
  const link = await screen.findByRole('link', { name: 'Edit or delete' })
  open(link.getAttribute('href')!)
  expect(await value('Title')).toBe('Tunic')
  expect(screen.queryByText('How it ended')).toBeNull()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(true)
  await type('Title', 'Tunic 2')
  await type('Platform', 'PC')
  await type('Year', '2028')
  await tap('Save changes')
  await screen.findByText('Changes saved')
  expect(await repos.games.get(gameId)).toMatchObject({ title: 'Tunic 2', platform: 'PC', releaseDate: '2028', stage: 'backlog' })
  expect(drafts.getEditGame(gameId)).toBeNull()
})

test('a past game: how it ended, hours and tier can change', async () => {
  const { gameId } = await repos.games.add(ico)
  open(`#/edit-game/${gameId}`)
  render(<App />)
  expect(await value('Hours played')).toBe('9')
  await tap('Dropped')
  await type('Hours played', '12')
  await tap('S')
  await tap('Save changes')
  await screen.findByText('Changes saved')
  expect(await repos.games.get(gameId)).toMatchObject({ stage: 'dropped', tier: 'S' })
  expect(await repos.clockReadings.list()).toMatchObject([{ inGameMinutes: 720 }])
})

test('unsaved changes stay when I leave, until I use the saved version', async () => {
  const { gameId } = await repos.games.add(ico)
  open(`#/edit-game/${gameId}`)
  render(<App />)
  await type(/^Review/, 'Half a tho')
  open('#/library')
  await screen.findByRole('heading', { name: 'Library' })
  open(`#/edit-game/${gameId}`)
  expect(await value(/^Review/)).toBe('Half a tho')
  await tap('Use saved')
  expect(await value(/^Review/)).toBe('')
  await tap('Undo')
  expect(await value(/^Review/)).toBe('Half a tho')
  drafts.setEditGame(gameId, null)
})

test('a title another game has asks first', async () => {
  await repos.games.add(ico)
  const { gameId } = await repos.games.add(tunic)
  open(`#/edit-game/${gameId}`)
  render(<App />)
  await type('Title', 'ico')
  await tap('Save changes')
  expect((await screen.findByRole('alert')).textContent).toMatch(/already in your library, under Finished/)
  await wait(420)
  await tap('Save anyway')
  await screen.findByText('Changes saved')
  expect((await repos.games.get(gameId))?.title).toBe('ico')
})

test('Delete says what goes with the game, and Undo brings it all back', async () => {
  const { gameId } = await repos.games.add(ico)
  open(`#/edit-game/${gameId}`)
  render(<App />)
  await screen.findByText('Also deletes its 1 clock time.')
  await tap('Delete game')
  await screen.findByText('Deleted Ico')
  expect(await repos.games.list()).toEqual([])
  await tap('Undo')
  await waitFor(async () => expect(await repos.games.list()).toHaveLength(1))
  expect(await repos.clockReadings.list()).toMatchObject([{ inGameMinutes: 540 }])
})
