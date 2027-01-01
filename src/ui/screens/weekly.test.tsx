// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

// The weekly check-in, through the whole app (P2.22).

const { repos, drafts } = getAppData()
const DAY = 24 * 60 * 60_000
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString()
let runs: Record<string, string>

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  drafts.setWeekly(null)
  await repos.settings.update({ loggingStyle: 'weekly', weeklyDay: 0, weeklyCheckedAt: null })
  runs = {}
  for (const title of ['FF7', 'Balatro']) {
    const game = await repos.games.create({
      title, coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false, completionGoal: 'none',
      trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
    })
    await repos.games.startPlaying(game.id)
    runs[title] = (await repos.playthroughs.listBy('gameId', game.id))[0].id
  }
  await repos.clockReadings.record({ playthroughId: runs.FF7, sessionId: null, inGameMinutes: 505, takenAt: ago(7), source: 'weekly' })
  await repos.clockReadings.record({ playthroughId: runs.Balatro, sessionId: null, inGameMinutes: 1862, takenAt: ago(7), source: 'weekly' })
  window.location.hash = '#/'
})
afterEach(cleanup)

/** Past the moment in which a second tap counts as a double tap. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 420)))
const tap = async (name: string) => {
  const button = await screen.findByRole('button', { name })
  await settle()
  fireEvent.click(button)
}
const open = async () => {
  render(<App />)
  await tap('Check-in')
  await screen.findByRole('group', { name: 'FF7' })
}
const box = (game: string, name: string) => within(screen.getByRole('group', { name: game })).getByRole('textbox', { name }) as HTMLInputElement
const type = (game: string, hours: string, minutes: string) => {
  fireEvent.change(box(game, 'Hours'), { target: { value: hours } })
  fireEvent.change(box(game, 'Minutes'), { target: { value: minutes } })
}
const clocks = async () => (await repos.clockReadings.list()).map((r) => r.inGameMinutes).sort((a, b) => a - b)
const row = () => screen.queryByRole('link', { name: /eekly check-in/ })

test('a check-in saves every game typed, shows the week on Home, and Undo brings it back', async () => {
  await open()
  expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true)
  type('FF7', '10', '35')
  type('Balatro', '31', '42')
  expect(screen.getByText('+2h 10m')).toBeTruthy()
  expect(screen.getByText('2h 50m')).toBeTruthy()
  await tap('Done')
  await screen.findByText('Check-in saved')
  expect(await screen.findByRole('heading', { name: 'FF7' })).toBeTruthy() // played most
  expect(screen.getByText('2h 10m last week')).toBeTruthy()
  expect(row()).toBeNull()
  expect(await clocks()).toEqual([505, 635, 1862, 1902])

  await tap('Undo')
  await screen.findByRole('group', { name: 'FF7' })
  expect(box('FF7', 'Hours').value).toBe('10')
  expect(await clocks()).toEqual([505, 1862])
})

test('a clock time that looks wrong needs Save anyway', async () => {
  await open()
  type('FF7', '0', '30')
  await tap('Done')
  expect(screen.getByRole('alert').textContent).toContain('Your last clock time was 8:25')
  expect(await clocks()).toEqual([505, 1862])
  await tap('Save anyway')
  await screen.findByText('Check-in saved')
  expect(await clocks()).toEqual([30, 505, 1862])
})

test('a game started this week can count its whole clock', async () => {
  const [old] = await repos.clockReadings.listBy('playthroughId', runs.Balatro)
  await repos.clockReadings.softDelete(old.id)
  await open()
  expect(screen.queryByRole('checkbox')).toBeNull()
  type('Balatro', '0', '03')
  expect(screen.getByText('Starting point')).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: 'New save? Count all of it' }))
  expect(screen.getByText('+3m')).toBeTruthy()
  await tap('Done')
  await screen.findByText('Check-in saved')
  expect(await clocks()).toEqual([0, 3, 505])
})

test('leaving keeps what was typed, and Home says so', async () => {
  await open()
  type('FF7', '10', '35')
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  await waitFor(() => expect(row()?.textContent).toContain('Unsaved weekly check-in'))
  fireEvent.click(row()!)
  await screen.findByRole('group', { name: 'FF7' })
  expect(box('FF7', 'Minutes').value).toBe('35')
})

test('Skip saves no clock times, takes the row away, and can be undone', async () => {
  render(<App />)
  await waitFor(() => expect(row()?.textContent).toContain('How far'))
  fireEvent.click(row()!)
  await tap('Skip this week')
  await screen.findByText('Skipped this week')
  await waitFor(() => expect(row()).toBeNull())
  expect(await clocks()).toEqual([505, 1862])
  await tap('Undo')
  await screen.findByRole('group', { name: 'FF7' })
  expect((await repos.settings.get()).weeklyCheckedAt).toBeNull()
})

test('Settings offers it, with the day to ask on', async () => {
  await repos.settings.update({ loggingStyle: 'startEnd' })
  window.location.hash = '#/settings'
  render(<App />)
  const style = (await screen.findByRole('combobox', { name: 'How I log' })) as HTMLSelectElement
  expect(screen.queryByRole('combobox', { name: 'Ask me on' })).toBeNull()
  fireEvent.change(style, { target: { value: 'weekly' } })
  fireEvent.change(await screen.findByRole('combobox', { name: 'Ask me on' }), { target: { value: '1' } })
  await waitFor(async () => expect(await repos.settings.get()).toMatchObject({ loggingStyle: 'weekly', weeklyDay: 1 }))
})

test('Settings has the day too when only one game is logged once a week (P4a.5)', async () => {
  await repos.settings.update({ loggingStyle: 'startEnd' })
  const [game] = await repos.games.list()
  await repos.games.update(game.id, { loggingStyle: 'weekly' })
  window.location.hash = '#/settings'
  render(<App />)
  fireEvent.change(await screen.findByRole('combobox', { name: 'Weekly check-in on' }), { target: { value: '3' } })
  await waitFor(async () => expect((await repos.settings.get()).weeklyDay).toBe(3))
  await repos.games.update(game.id, { loggingStyle: null })
})
