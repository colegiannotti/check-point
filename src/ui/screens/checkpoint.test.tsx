// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

// "Only when I stop", through the whole app (P2.19).

const { repos, drafts } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()
let playthroughId: string

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  for (const d of drafts.getCheckpoints()) drafts.setCheckpoint(d.playthroughId, null)
  await repos.settings.update({ loggingStyle: 'onStop' })
  const game = await repos.games.create({
    title: 'Slice & Dice', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
  await repos.games.startPlaying(game.id)
  playthroughId = (await repos.playthroughs.list())[0].id
  window.location.hash = '#/'
})
afterEach(cleanup)

/** The clock said 18:07 a day ago. */
const clockKnown = () =>
  repos.clockReadings.record({ playthroughId, sessionId: null, inGameMinutes: 1087, takenAt: ago(24 * 60), source: 'manual' })
/** Past the moment in which a second tap counts as a double tap. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 420)))
const tap = async (name: string) => {
  const button = await screen.findByRole('button', { name })
  await settle()
  fireEvent.click(button)
}
const NOTE = /What were you about to do/
const field = (name: string | RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } })
const done = () => screen.getByRole('button', { name: /Done|Save anyway/ }) as HTMLButtonElement
const open = async () => {
  render(<App />)
  await tap('Checkpoint')
  await screen.findByRole('textbox', { name: NOTE })
}
const sessions = () => repos.sessions.list()
const clocks = async () => (await repos.clockReadings.list()).map((r) => r.inGameMinutes).sort((a, b) => a - b)
const notes = () => repos.logEntries.list()

test('Checkpoint takes the place of Start, and opening it saves nothing', async () => {
  await open()
  expect(window.location.hash).toBe(`#/checkpoint/${playthroughId}`)
  expect(done().disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  await screen.findByRole('button', { name: 'Checkpoint' })
  expect(screen.queryByRole('button', { name: 'Start session' })).toBeNull()
  expect(screen.queryByText(/Unsaved/)).toBeNull()
  expect([await sessions(), await clocks(), await notes()]).toEqual([[], [], []])
})

test('with no clock time yet it asks how long; Undo brings the screen back as it was', async () => {
  await open()
  expect(screen.getByText('How long did you play?', { selector: '.clock-heading' })).toBeTruthy()
  type(NOTE, 'Boss 20 next')
  type('Hours', '1')
  type('Minutes', '30')
  await tap('Done')
  await screen.findByText('Checkpoint saved')
  expect(await screen.findByText('1h 30m')).toBeTruthy()
  expect(screen.getByText('Boss 20 next')).toBeTruthy()
  const [session] = await sessions()
  expect(Date.parse(session.endedAt!) - Date.parse(session.startedAt)).toBe(90 * MINUTE)
  expect(drafts.getCheckpoints()).toEqual([])

  await tap('Undo')
  await screen.findByRole('textbox', { name: NOTE })
  expect([field(NOTE).value, field('Hours').value, field('Minutes').value]).toEqual(['Boss 20 next', '1', '30'])
  expect([await sessions(), await notes()]).toEqual([[], []])
})

test('with a clock time it asks for the clock, and saves that without a session', async () => {
  await clockKnown()
  await open()
  expect(screen.getByText('Last time it said 18:07.')).toBeTruthy()
  type('Hours', '19')
  type('Minutes', '30')
  await tap('Done')
  await screen.findByText('19h 30m')
  expect(await sessions()).toEqual([])
  expect(await clocks()).toEqual([1087, 1170])
  expect(screen.queryByText(/session/, { selector: '.dash-stats *' })).toBeNull() // no "0 sessions"
})

test('the question can be switched both ways, and the numbers never cross over', async () => {
  await open()
  type('Hours', '1')
  await tap('Use the in-game clock')
  expect(screen.getByText('In-game clock', { selector: '.clock-heading' })).toBeTruthy()
  expect(field('Hours').value).toBe('')
  type('Hours', '18')
  type('Minutes', '49')
  await tap('Done')
  await waitFor(async () => expect(await clocks()).toEqual([1129]))
  expect(await sessions()).toEqual([])
  await tap('Checkpoint')
  await tap('Enter how long I played')
  expect(screen.getByText('How long did you play?', { selector: '.clock-heading' })).toBeTruthy()
})

test('left without Done, what was typed waits on Home and opens again', async () => {
  await open()
  type('Minutes', '45')
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  const line = await screen.findByRole('link', { name: /Unsaved play time/ })
  expect(line.textContent).toContain('45m')
  fireEvent.click(line)
  await screen.findByRole('textbox', { name: NOTE })
  expect(field('Minutes').value).toBe('45')
  type(NOTE, 'Boss 20 next')
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect((await screen.findByRole('link', { name: /Unsaved note/ })).textContent).toContain('Boss 20 next')
})

test('a clock time or length that looks wrong warns on the first Done and saves on the second', async () => {
  await clockKnown()
  await open()
  type('Hours', '0')
  type('Minutes', '30')
  await tap('Done')
  expect((await screen.findByRole('alert')).textContent).toContain('from 18h 7m to 30m')
  expect(await clocks()).toEqual([1087])
  // The second tap of a double tap doesn't answer it.
  fireEvent.click(done())
  await settle()
  expect(await clocks()).toEqual([1087])
  await tap('Enter how long I played')
  expect(screen.queryByRole('alert')).toBeNull()
  type('Hours', '18')
  await tap('Done')
  expect((await screen.findByRole('alert')).textContent).toBe('That’s 18h 0m in one go. Is it a typo?')
  expect(await sessions()).toEqual([])
  await tap('Save anyway')
  await waitFor(async () => expect(await sessions()).toHaveLength(1))
})

test('a session still running ends the normal way first', async () => {
  await clockKnown()
  await repos.sessions.create({ playthroughId, startedAt: ago(42), endedAt: null, endState: 'known', stillPlayingAt: null })
  render(<App />)
  await tap('End session')
  await screen.findByText(/Slice & Dice · 42m · ended/)
  await tap('Done')
  expect(await screen.findByRole('button', { name: 'Checkpoint' })).toBeTruthy()
})

test('no session question comes up, however long ago I last logged', async () => {
  await repos.checkpoints.save(playthroughId, { played: { minutes: 90, endedAt: ago(3 * 24 * 60) } })
  render(<App />)
  await screen.findByRole('button', { name: 'Checkpoint' })
  await settle()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText(/Forgotten session/)).toBeNull()
})

test('Settings switches between the two ways', async () => {
  window.location.hash = '#/settings'
  render(<App />)
  const picker = (await screen.findByRole('combobox', { name: 'How I log' })) as HTMLSelectElement
  expect(picker.value).toBe('onStop')
  fireEvent.change(picker, { target: { value: 'startEnd' } })
  await waitFor(() => expect(picker.value).toBe('startEnd'))
  expect((await repos.settings.get()).loggingStyle).toBe('startEnd')
  act(() => void (window.location.hash = '#/'))
  expect(await screen.findByRole('button', { name: 'Start session' })).toBeTruthy()
})

test('opened for a game that was deleted, it says so', async () => {
  window.location.hash = '#/checkpoint/gone'
  render(<App />)
  expect(await screen.findByText(/nothing to log here/)).toBeTruthy()
})
