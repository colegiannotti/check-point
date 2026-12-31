// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getAppData } from '../../data'
import { formatTimeOfDay } from '../../logic'
import App from '../App'

// One-tap Start and End, and the screens after them, through the whole app (P2.16).

const { repos, drafts } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  for (const d of drafts.getStops()) drafts.setStop(d.sessionId, null)
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null, loggingStyle: null, endless: false, platform: null,
  })
  await repos.games.startPlaying(game.id)
  window.location.hash = '#/'
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

/** The clock said 18:07 a day ago. */
async function clockKnown() {
  const [playthrough] = await repos.playthroughs.list()
  await repos.clockReadings.record({
    playthroughId: playthrough.id, sessionId: null, inGameMinutes: 1087, takenAt: ago(24 * 60), source: 'manual',
  })
}
/** Started 42 minutes ago, so the clock should say 18:49. */
async function running() {
  await clockKnown()
  const [playthrough] = await repos.playthroughs.list()
  return repos.sessions.create({
    playthroughId: playthrough.id, startedAt: ago(42), endedAt: null, endState: 'known', stillPlayingAt: null,
  })
}
/** Past the moment in which a second tap counts as a double tap. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 420)))
const tap = async (name: string) => {
  const button = await screen.findByRole('button', { name })
  await settle()
  fireEvent.click(button)
}
const field = (name: string | RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } })
const NOTE = /What were you about to do/
const openStop = async () => {
  render(<App />)
  await tap('End session')
  await screen.findByRole('button', { name: 'Done' })
}
const sessions = () => repos.sessions.list()
const readings = async (source: string) => (await repos.clockReadings.list()).filter((r) => r.source === source)
const notes = () => repos.logEntries.list()

test('Start is one tap with no question when a clock time is known, saves no estimate, and Undo removes it', async () => {
  await clockKnown()
  render(<App />)
  await tap('Start session')
  await screen.findByRole('button', { name: 'End session' })
  expect(window.location.hash).toBe('#/')
  expect(await sessions()).toMatchObject([{ endedAt: null }])
  expect(await readings('sessionStart')).toEqual([])
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await screen.findByRole('button', { name: 'Start session' })
  expect(await sessions()).toEqual([])
})

test('a double tap on Start does not end the session it just started', async () => {
  await clockKnown()
  render(<App />)
  await tap('Start session')
  fireEvent.click(await screen.findByRole('button', { name: 'End session' }))
  await settle()
  expect(await sessions()).toMatchObject([{ endedAt: null }])
})

test('with no clock time yet, Start runs the session and then asks; the answer counts from its start', async () => {
  render(<App />)
  await tap('Start session')
  await screen.findByRole('textbox', { name: 'Hours' })
  const [session] = await sessions()
  expect(session.endedAt).toBeNull()
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
  type('Hours', '8')
  type('Minutes', '25')
  await tap('Save')
  await screen.findByRole('button', { name: 'End session' })
  expect(await readings('sessionStart')).toMatchObject([{ inGameMinutes: 505, sessionId: session.id, takenAt: session.startedAt }])
})

test('the clock question can be skipped, or the start undone', async () => {
  render(<App />)
  await tap('Start session')
  await tap('Skip')
  await screen.findByRole('button', { name: 'End session' })
  const [session] = await sessions()
  expect(await repos.clockReadings.list()).toEqual([])
  act(() => void (window.location.hash = `#/start/${session.id}`))
  await tap('Undo')
  await waitFor(async () => expect(await sessions()).toEqual([]))
})

test('End saves on the tap; Done with nothing typed saves nothing more', async () => {
  await running()
  await openStop()
  const [session] = await sessions()
  expect(session.endedAt).not.toBeNull()
  expect(screen.getByText(`Final Fantasy VII · 42m · ended ${formatTimeOfDay(session.endedAt!)}`)).toBeTruthy()
  expect([field('Hours').value, field('Minutes').value]).toEqual(['', ''])
  await tap('Done')
  await screen.findByText('Session ended · 42m')
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  expect(await notes()).toEqual([])
  expect(await readings('sessionEnd')).toEqual([])
})

test('Undo on the stop screen runs the session on, and the typed note is there at the next End', async () => {
  await running()
  await openStop()
  type(NOTE, 'Mythril Mine')
  await tap('Undo')
  await screen.findByText('Session live')
  expect(await sessions()).toMatchObject([{ endedAt: null }])
  expect(screen.queryByText(/Unsaved note/)).toBeNull()
  await tap('End session')
  await screen.findByRole('button', { name: 'Done' })
  expect(field(NOTE).value).toBe('Mythril Mine')
})

test('the note and the confirmed estimate go to the session just ended; Undo brings the screen back', async () => {
  const { id } = await running()
  await openStop()
  type(NOTE, 'Mythril Mine')
  fireEvent.click(screen.getByRole('button', { name: 'It says 18:49' }))
  expect([field('Hours').value, field('Minutes').value]).toEqual(['18', '49'])
  await tap('Done')
  expect(await screen.findByText(/Where you left off/)).toBeTruthy()
  const [session] = await sessions()
  expect(await notes()).toMatchObject([{ sessionId: id, type: 'nextSessionNote', text: 'Mythril Mine' }])
  expect(await readings('sessionEnd')).toMatchObject([{ sessionId: id, inGameMinutes: 1129, takenAt: session.endedAt }])
  expect(drafts.getStops()).toEqual([])

  await tap('Undo')
  await screen.findByRole('textbox', { name: NOTE }) // Home has a Done button too
  expect([field(NOTE).value, field('Hours').value]).toEqual(['Mythril Mine', '18'])
  expect(await notes()).toEqual([])
  expect(await readings('sessionEnd')).toEqual([])
  expect((await sessions())[0].endedAt).toBe(session.endedAt)
})

test('left without Done, what was typed waits on Home and opens again', async () => {
  const { id } = await running()
  await openStop()
  type(NOTE, 'Mythril Mine')
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  const line = await screen.findByRole('link', { name: /Unsaved note/ })
  expect(line.textContent).toContain('Mythril Mine')
  expect(line.getAttribute('href')).toBe(`#/stop/${id}`)
  expect(await notes()).toEqual([])
  fireEvent.click(line)
  await screen.findByRole('button', { name: 'Done' })
  expect(field(NOTE).value).toBe('Mythril Mine')
})

test('a clock that moved less offers its own length, and only using it changes the session', async () => {
  const { startedAt } = await running()
  await openStop()
  type('Hours', '18')
  type('Minutes', '37')
  expect(screen.getByText('The clock moved about 30m. The timer says 42m.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Use 30m' }))
  expect(screen.getByRole('button', { name: 'Keep 42m' })).toBeTruthy()
  await tap('Done')
  await screen.findByText('Session ended · 30m')
  const [session] = await sessions()
  expect(Date.parse(session.endedAt!) - Date.parse(startedAt)).toBe(30 * MINUTE)
  expect(await readings('sessionEnd')).toMatchObject([{ inGameMinutes: 1117, takenAt: session.endedAt }])
})

test('an impossible clock warns on the first Done and saves on the second', async () => {
  await running()
  await openStop()
  type('Hours', '88')
  type('Minutes', '51')
  await tap('Done')
  expect((await screen.findByRole('alert')).textContent).toContain('Is it a typo?')
  expect(await readings('sessionEnd')).toEqual([])
  // Another impossible time gets its own warning.
  type('Hours', '89')
  expect(screen.queryByRole('alert')).toBeNull()
  await tap('Done')
  await screen.findByRole('alert')
  await tap('Save anyway')
  await waitFor(async () => expect(await readings('sessionEnd')).toMatchObject([{ inGameMinutes: 89 * 60 + 51 }]))
})

test('a clock lower than the last one warns with the numbers, and fixing it clears the warning', async () => {
  await running()
  await openStop()
  type('Hours', '0')
  type('Minutes', '30')
  await tap('Done')
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Your last clock time was 18:07. Saving this changes your playtime from 18h 49m to 30m.',
  )
  expect(await readings('sessionEnd')).toEqual([])
  type('Hours', '18')
  type('Minutes', '49')
  expect(screen.queryByRole('alert')).toBeNull()
  await tap('Done')
  await waitFor(async () => expect(await readings('sessionEnd')).toMatchObject([{ inGameMinutes: 1129 }]))
})

test('a double tap on Done does not also answer the warning', async () => {
  await running()
  await openStop()
  type('Hours', '0')
  type('Minutes', '30')
  await tap('Done')
  fireEvent.click(await screen.findByRole('button', { name: 'Save anyway' }))
  await settle()
  expect(await readings('sessionEnd')).toEqual([])
  expect(screen.getByRole('alert')).toBeTruthy()
})

test('the question after Start warns too, when a clock time was saved before', async () => {
  const session = await running()
  window.location.hash = `#/start/${session.id}`
  render(<App />)
  await screen.findByRole('textbox', { name: 'Hours' })
  type('Hours', '0')
  type('Minutes', '30')
  await tap('Save')
  expect((await screen.findByRole('alert')).textContent).toContain('Your last clock time was 18:07.')
  expect(await readings('sessionStart')).toEqual([])
  await tap('Save anyway')
  await waitFor(async () => expect(await readings('sessionStart')).toMatchObject([{ inGameMinutes: 30 }]))
})

test('will not save something that is not a clock time', async () => {
  await running()
  await openStop()
  type('Minutes', '75')
  expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true)
})

test('opened for a running session, it says so', async () => {
  const { id } = await running()
  window.location.hash = `#/stop/${id}`
  render(<App />)
  expect(await screen.findByText(/nothing to add here/)).toBeTruthy()
})

test('Home shows the live strip, and it and the playtime move on when a minute passes', async () => {
  await running()
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  render(<App />)
  expect(await screen.findByText('Session live')).toBeTruthy()
  expect(screen.getByText('42m')).toBeTruthy()
  expect(screen.getByText('In-game ~18:49')).toBeTruthy()
  await act(async () => {}) // the strip can show just before its effect starts listening
  // Back from the background after 5 minutes: iOS pauses timers there.
  vi.setSystemTime(Date.now() + 5 * MINUTE)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.getByText('47m')).toBeTruthy()
  expect(screen.getByText('18h 54m')).toBeTruthy()
})
