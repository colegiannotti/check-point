// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import { whenText } from '../../logic'
import App from '../App'

// A game's sessions and clock times, through the whole app (P4a.6).

const { repos } = getAppData()
const HOUR = 60 * 60_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()
let gameId: string
let playthroughId: string

/** Clock times: 1:00 three days ago, 3:00 two days ago, 5:00 yesterday. */
beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  await repos.settings.update({ pinnedGameId: null, loggingStyle: 'startEnd' })
  gameId = (await repos.games.add({ title: 'Nioh 2', platform: 'PS5', stage: 'playing', releaseDate: null, endless: false })).gameId
  playthroughId = (await repos.playthroughs.listBy('gameId', gameId))[0].id
  for (const [hours, minutes] of [[72, 60], [48, 180], [24, 300]]) {
    await repos.clockReadings.record({ playthroughId, sessionId: null, inGameMinutes: minutes, takenAt: ago(hours), source: 'manual' })
  }
})
afterEach(cleanup)

/** Past the moment in which a second tap counts as a double tap. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 420)))
const go = (hash: string) =>
  act(() => {
    history.pushState(null, '', hash)
    window.dispatchEvent(new Event('hashchange'))
  })
async function open(hash: string, heading: string) {
  // A step back in the history to return to, as if I came from the game's page.
  window.location.hash = `#/game/${gameId}`
  render(<App />)
  await screen.findByRole('heading', { name: 'Nioh 2' })
  if (hash !== '') go(hash)
  await screen.findByRole('heading', { name: heading })
  // The guard against double taps starts once the screen has loaded.
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull())
  await settle()
}
const tap = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name }))
  await settle()
}
const type = (hours: string, minutes: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Hours' }), { target: { value: hours } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Minutes' }), { target: { value: minutes } })
}
const clocks = async () => (await repos.clockReadings.listBy('playthroughId', playthroughId)).map((r) => r.inGameMinutes).sort((a, b) => a - b)
const idOf = async (minutes: number) => (await repos.clockReadings.listBy('playthroughId', playthroughId)).find((r) => r.inGameMinutes === minutes)!.id

test('the page shows the last three, and See all the whole list', async () => {
  await repos.sessions.start(playthroughId)
  await open('', 'Sessions and clock times')
  const rows = screen.getAllByRole('link', { name: /· (Session|Clock time)/ })
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining('In progress'), expect.stringContaining('+2h 0m5:00'), expect.stringContaining('+2h 0m3:00'),
  ])
  expect(screen.getByRole('link', { name: 'See all 4' }).getAttribute('href')).toBe(`#/history/${gameId}`)
  go(`#/history/${gameId}`)
  await screen.findByText('First clock time')
  expect(screen.getAllByRole('listitem')).toHaveLength(4)
})

test('adding one without a session, with Undo', async () => {
  await open(`#/add-clock/${playthroughId}`, 'Add clock time')
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  type('6', '30')
  await tap('Save')
  await screen.findByText('Clock time saved')
  expect(await clocks()).toEqual([60, 180, 300, 390])
  await screen.findByText('+1h 30m')
  await tap('Undo')
  await waitFor(async () => expect(await clocks()).toEqual([60, 180, 300]))
})

test('one for an earlier day is checked against the day after it', async () => {
  await open(`#/add-clock/${playthroughId}`, 'Add clock time')
  type('3', '30')
  fireEvent.change(screen.getByLabelText('When it said that'), { target: { value: whenText(ago(60)) } })
  expect(screen.getByText('Before it: 1:00 · After it: 3:00')).toBeTruthy()
  await tap('Save')
  expect(screen.getByRole('alert').textContent).toContain('The clock time after it was 3:00, which is lower')
  expect(await clocks()).toEqual([60, 180, 300])
  await tap('Save anyway')
  await screen.findByText('Clock time saved')
  expect(await clocks()).toEqual([60, 180, 210, 300])
})

test('a changed date takes the warning back', async () => {
  await open(`#/add-clock/${playthroughId}`, 'Add clock time')
  type('3', '30')
  await tap('Save')
  await screen.findByRole('button', { name: 'Save anyway' })
  fireEvent.change(screen.getByLabelText('When it said that'), { target: { value: whenText(ago(36)) } })
  expect(screen.queryByRole('alert')).toBeNull()
  await tap('Save')
  await screen.findByText('Clock time saved')
})

test('a day still to come can’t be saved', async () => {
  await open(`#/add-clock/${playthroughId}`, 'Add clock time')
  type('6', '30')
  fireEvent.change(screen.getByLabelText('When it said that'), { target: { value: whenText(ago(-24)) } })
  expect(screen.getByRole('alert').textContent).toContain('still to come')
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
})

test('changing one', async () => {
  await open(`#/clock/${await idOf(180)}`, 'Clock time')
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  type('2', '45')
  await tap('Save')
  await screen.findByText('Changes saved')
  expect(await clocks()).toEqual([60, 165, 300])
})

test('deleting one, with Undo', async () => {
  await open(`#/clock/${await idOf(300)}`, 'Clock time')
  await tap('Delete clock time')
  await screen.findByText('Clock time deleted')
  expect(await clocks()).toEqual([60, 180])
  await tap('Undo')
  await waitFor(async () => expect(await clocks()).toEqual([60, 180, 300]))
})

test('a session: its clock time keeps its date, and deleting it can be undone', async () => {
  const session = await repos.sessions.start(playthroughId, { clockMinutes: 310 })
  await repos.sessions.end(session.id)
  await open(`#/session/${session.id}`, 'Session')
  expect(screen.getByText('Its 1 clock time stays. Your playtime stays 5h 10m.')).toBeTruthy()
  const link = screen.getByRole('link', { name: /At the start/ })
  expect(link.getAttribute('href')).toBe(`#/clock/${await idOf(310)}`)

  await tap('Delete session')
  await screen.findByText('Session deleted')
  expect(await repos.sessions.get(session.id)).toBeUndefined()
  expect(await clocks()).toContain(310)
  await tap('Undo')
  await waitFor(async () => expect(await repos.sessions.get(session.id)).toBeDefined())

  go(`#/clock/${await idOf(310)}`)
  await screen.findByText(/Start of a session/)
  expect(screen.queryByLabelText('When it said that')).toBeNull()
})

test('a game never started has no list; what is gone says so', async () => {
  const other = await repos.games.add({ title: 'Ico', platform: null, stage: 'backlog', releaseDate: null, endless: false })
  window.location.hash = `#/game/${other.gameId}`
  render(<App />)
  await screen.findByRole('heading', { name: 'Ico' })
  expect(screen.queryByText('Sessions and clock times')).toBeNull()
  for (const hash of ['#/session/x', '#/clock/x', '#/history/x']) {
    go(hash)
    await screen.findByText(/was deleted or doesn't exist/)
  }
})
