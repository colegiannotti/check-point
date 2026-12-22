// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getAppData } from '../data'
import App from './App'

const { repos } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()
const plus = (time: string, minutes: number) => new Date(Date.parse(time) + minutes * MINUTE).toISOString()

/** FF7 at 18:07 when a session started this many minutes ago (max 240, auto-close at 250). */
async function sessionStarted(minutesAgo: number, withClock = true) {
  const [playthrough] = await repos.playthroughs.list()
  const startedAt = ago(minutesAgo)
  const session = await repos.sessions.create({
    playthroughId: playthrough.id, startedAt, endedAt: null, autoClosed: false, stillPlayingAt: null,
  })
  if (withClock) await repos.clockReadings.create({
    playthroughId: playthrough.id, sessionId: session.id, inGameMinutes: 1087, takenAt: startedAt, source: 'sessionStart',
  })
  return session
}

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null,
  })
  await repos.games.startPlaying(game.id)
  window.location.hash = '#/'
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

const popup = () => screen.findByRole('dialog')
const noPopup = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
const tap = async (name: string) => fireEvent.click(within(await popup()).getByRole('button', { name }))
/** Types into a card's two number boxes, then leaves them. */
const type = (card: string, hours: string, minutes: string) => {
  const boxes = within(screen.getByRole('group', { name: card }))
  fireEvent.change(boxes.getByRole('textbox', { name: 'Hours' }), { target: { value: hours } })
  fireEvent.change(boxes.getByRole('textbox', { name: 'Minutes' }), { target: { value: minutes } })
  fireEvent.blur(boxes.getByRole('textbox', { name: 'Minutes' }))
}
const CLOCK = 'In-game clock'
const LENGTH = 'How long did you play?'
const card = (name: string) => screen.queryByRole('group', { name })
const saveButton = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
const theSession = async () => (await repos.sessions.list())[0]
const endReadings = async () => (await repos.clockReadings.list()).filter((r) => r.source === 'sessionEnd')

test('asks at the max, and Yes keeps the session open and saves the tap', async () => {
  await sessionStarted(241)
  render(<App />)
  expect((await popup()).textContent).toContain('Are you still playing?')
  await tap('Yes, still playing')
  await noPopup()
  const session = await theSession()
  expect(session.endedAt).toBeNull()
  expect(Date.now() - Date.parse(session.stillPlayingAt!)).toBeLessThan(5000)
})

test('pops up by itself when the max is reached while the app is open', async () => {
  await sessionStarted(240 - 0.4 / 60)
  render(<App />)
  await screen.findByText('Session live')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect((await popup()).textContent).toContain('Are you still playing?')
})

test('No ends the session at the tap; "I just stopped" keeps that', async () => {
  await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  await screen.findByRole('button', { name: 'I just stopped' })
  const { endedAt } = await theSession() // already saved, so walking away loses nothing
  expect(Date.now() - Date.parse(endedAt!)).toBeLessThan(5000)
  await tap('I just stopped')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt, autoClosed: false })
  expect(await endReadings()).toEqual([])
})

test('after No, the in-game clock can show I stopped earlier', async () => {
  const { startedAt } = await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  await screen.findByRole('button', { name: 'I just stopped' })
  type(CLOCK, '19', '37') // 18:07 at the start
  await tap('Save')
  await noPopup()
  const endedAt = plus(startedAt, 90)
  expect(await theSession()).toMatchObject({ endedAt, autoClosed: false })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1177, takenAt: endedAt }])
})

test('opened after the deadline: closes the session, and asks again until it is checked', async () => {
  const { startedAt } = await sessionStarted(600)
  const first = render(<App />)
  expect((await popup()).textContent).toContain('Final Fantasy VII')
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 250), autoClosed: true })
  first.unmount() // iOS killed the app

  render(<App />)
  await popup()
  expect(saveButton().disabled).toBe(true)
  await tap('Not sure, keep 4h 10m')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 250), autoClosed: false })
  expect(await endReadings()).toEqual([])
})

test('the in-game clock sets the end time and the playtime', async () => {
  const { startedAt } = await sessionStarted(600)
  render(<App />)
  await popup()
  expect(card(LENGTH)).toBeNull()
  type(CLOCK, '19', '42')
  expect(screen.getByText(/You played 1h 35m, until/)).toBeTruthy()
  await tap('Save')
  await noPopup()
  const endedAt = plus(startedAt, 95)
  expect(await theSession()).toMatchObject({ endedAt, autoClosed: false })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1182, takenAt: endedAt }])
  expect(await screen.findByText('19h 42m')).toBeTruthy()
})

test('can take how long I played instead, saving no clock time', async () => {
  const { startedAt } = await sessionStarted(600)
  render(<App />)
  await tap('Enter how long I played')
  expect(card(CLOCK)).toBeNull()
  type(LENGTH, '11', '0')
  expect(screen.getByText(/longer than the time since you started/)).toBeTruthy()
  expect(saveButton().disabled).toBe(true)
  type(LENGTH, '2', '')
  await tap('Save')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 120), autoClosed: false })
  expect(await endReadings()).toEqual([])
})

test('a clock lower than at the start also asks how long, and saves both', async () => {
  const { startedAt } = await sessionStarted(600)
  render(<App />)
  await popup()
  type(CLOCK, '17', '50')
  type(LENGTH, '1', '15')
  await tap('Save')
  await noPopup()
  const endedAt = plus(startedAt, 75)
  expect(await theSession()).toMatchObject({ endedAt })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1070, takenAt: endedAt }])
})

test('with no earlier clock time, asks how long first, with the clock optional', async () => {
  const { startedAt } = await sessionStarted(600, false)
  render(<App />)
  await popup()
  expect(card(CLOCK)).toBeTruthy()
  type(LENGTH, '1', '30')
  type(CLOCK, '5', '0')
  await tap('Save')
  await noPopup()
  const endedAt = plus(startedAt, 90)
  expect(await theSession()).toMatchObject({ endedAt })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 300, takenAt: endedAt }])
})

test('Not sure still saves a clock time I typed', async () => {
  const { startedAt } = await sessionStarted(600, false)
  render(<App />)
  await popup()
  type(CLOCK, '5', '0')
  await tap('Not sure, keep 4h 10m')
  await noPopup()
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 300, takenAt: plus(startedAt, 250) }])
})

test('unanswered for 10 minutes in the background, the question becomes the check', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  await sessionStarted(241)
  render(<App />)
  expect((await popup()).textContent).toContain('Are you still playing?')
  vi.setSystemTime(Date.now() + 30 * MINUTE)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  await screen.findByRole('button', { name: 'Not sure, keep 4h 10m' })
  expect(await theSession()).toMatchObject({ autoClosed: true })
})

test('a half-typed note survives the pop-up', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  await sessionStarted(230)
  window.location.hash = '#/entry'
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Entry text'), { target: { value: 'Aerith is' } })
  vi.setSystemTime(Date.now() + 11 * MINUTE)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  await tap('Yes, still playing')
  await noPopup()
  expect((screen.getByLabelText('Entry text') as HTMLTextAreaElement).value).toBe('Aerith is')
})

test('stays quiet on the End session screen, then asks after leaving it', async () => {
  await sessionStarted(241)
  window.location.hash = '#/end-session'
  render(<App />)
  await screen.findByRole('textbox', { name: 'Hours' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
  act(() => void (window.location.hash = '#/'))
  await popup()
})
