// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

// Adding a game by hand, through the whole app (P4a.4).

const { repos, drafts } = getAppData()
const tunic = { title: 'Tunic', platform: 'PS5', stage: 'backlog', releaseDate: null, endless: false } as const

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  drafts.setAddGame(null)
  window.location.hash = '#/library'
})
afterEach(cleanup)

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
const type = async (label: string, value: string) => fireEvent.change(await screen.findByLabelText(label), { target: { value } })
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const open = (hash: string) => act(() => void (window.location.hash = hash))
const titles = async () => (await repos.games.list()).map((g) => g.title)
const pressed = async (name: string) => (await screen.findByRole('button', { name })).getAttribute('aria-pressed')

test('only a title: saves to the backlog and goes back to the Library, where it shows', async () => {
  render(<App />)
  const add = await screen.findByRole('link', { name: 'Add a game' })
  open(add.getAttribute('href')!)
  expect((await screen.findByRole<HTMLButtonElement>('button', { name: 'Add game' })).disabled).toBe(true)
  await type('Title', 'Tunic')
  await tap('Add game')
  await screen.findByText('Added to Backlog')
  open('#/library') // happy-dom's history can't show going back; navigation.test.ts does
  await screen.findByRole('button', { name: /Tunic/ })
})

test('every field saves, and Undo removes the game and opens the form as it was', async () => {
  await repos.games.add(tunic)
  open('#/add-game')
  render(<App />)
  await type('Title', 'Silksong')
  await tap('Playing')
  await tap('PS5')
  await type('Year', '2025')
  await type('Month', '9')
  await type('Day', '4')
  fireEvent.click(screen.getByRole('switch', { name: /Endless/ }))
  await tap('Add game')
  await screen.findByText('Added to Playing')
  const game = (await repos.games.list()).find((g) => g.title === 'Silksong')
  expect(game).toMatchObject({ stage: 'playing', platform: 'PS5', releaseDate: '2025-09-04', endless: true })
  await tap('Undo')
  await waitFor(async () => expect(await titles()).toEqual(['Tunic']))
  expect((await screen.findByLabelText<HTMLInputElement>('Title')).value).toBe('Silksong')
  expect(await pressed('Playing')).toBe('true')
})

test('from Home it starts on Up next', async () => {
  open('#/add-game/up-next')
  render(<App />)
  expect(await pressed('Up next')).toBe('true')
})

test('a title I already have asks first, and another title is not affected', async () => {
  await repos.games.add(tunic)
  open('#/add-game')
  render(<App />)
  await type('Title', 'tunic')
  await tap('Add game')
  expect((await screen.findByRole('alert')).textContent).toMatch(/already in your library, under Backlog/)
  await type('Title', 'tunic 2')
  await screen.findByRole('button', { name: 'Add game' })
  await type('Title', 'tunic')
  await wait(420) // a tap right away would count as a double tap
  await tap('Add anyway')
  await screen.findByText('Added to Backlog')
  expect((await titles()).sort()).toEqual(['Tunic', 'tunic'])
})

test('the keyboard’s Done key only puts the keyboard away', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Tunic')
  const title = screen.getByLabelText('Title')
  title.focus()
  expect(fireEvent.keyDown(title, { key: 'Enter' })).toBe(false) // false = the form isn't sent
  expect(document.activeElement).not.toBe(title)
})

test('a date that does not exist is refused and nothing is saved', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Tunic')
  await type('Year', '2027')
  await type('Month', '2')
  await type('Day', '30')
  await tap('Add game')
  expect((await screen.findByRole('alert')).textContent).toBe('That month has no such day.')
  expect(await titles()).toEqual([])
})

test('leaving keeps what I typed, and Clear empties the form with Undo', async () => {
  open('#/add-game')
  render(<App />)
  await type('Title', 'Tun')
  open('#/library')
  await screen.findByRole('heading', { name: 'Library' })
  open('#/add-game')
  expect((await screen.findByLabelText<HTMLInputElement>('Title')).value).toBe('Tun')
  await tap('Clear')
  expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('')
  await tap('Undo')
  expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Tun')
})
