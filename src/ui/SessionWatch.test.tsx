// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getAppData } from '../data'
import { localInputValue } from '../logic'
import App from './App'

const { repos } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()
const plus = (time: string, minutes: number) => new Date(Date.parse(time) + minutes * MINUTE).toISOString()

/** FF7 at 18:07 when a session started this many minutes ago (max 240, auto-close at 250). */
async function sessionStarted(minutesAgo: number) {
  const [playthrough] = await repos.playthroughs.list()
  const startedAt = ago(minutesAgo)
  const session = await repos.sessions.create({
    playthroughId: playthrough.id, startedAt, endedAt: null, autoClosed: false, stillPlayingAt: null,
  })
  await repos.clockReadings.create({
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

test('No ends the session at the tap, then offers the clock time', async () => {
  await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  const minutes = (await screen.findByRole('textbox', { name: 'Minutes' })) as HTMLInputElement
  // Already saved, so walking away here loses nothing.
  const session = await theSession()
  expect(session).toMatchObject({ autoClosed: false })
  expect(Date.now() - Date.parse(session.endedAt!)).toBeLessThan(5000)
  expect(minutes.value).toBe('09') // 18:07 + 4h 2m
  fireEvent.change(minutes, { target: { value: '15' } })
  await tap('Save clock time')
  await noPopup()
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 22 * 60 + 15, takenAt: session.endedAt, sessionId: session.id }])
})

test('after No, the clock time can be skipped', async () => {
  await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  await screen.findByRole('textbox', { name: 'Minutes' })
  await tap('Skip')
  await noPopup()
  expect(await endReadings()).toEqual([])
})

test('opened after the deadline: closes the session, and asks again until it is checked', async () => {
  const { startedAt } = await sessionStarted(600)
  const first = render(<App />)
  expect((await popup()).textContent).toContain('Final Fantasy VII')
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 250), autoClosed: true })
  first.unmount() // iOS killed the app

  render(<App />)
  await popup()
  expect((screen.getByRole('textbox', { name: 'Hours' }) as HTMLInputElement).value).toBe('')
  await tap('Save')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 250), autoClosed: false })
  expect(await endReadings()).toEqual([])
})

test('checking it saves a corrected end time and clock time', async () => {
  const { startedAt } = await sessionStarted(600)
  render(<App />)
  await popup()
  const end = screen.getByLabelText('Stopped playing at')
  fireEvent.change(end, { target: { value: localInputValue(plus(startedAt, -5)) } })
  expect(screen.getByText(/before the session started/)).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)

  fireEvent.change(end, { target: { value: localInputValue(plus(startedAt, 90)) } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Hours' }), { target: { value: '19' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Minutes' }), { target: { value: '30' } })
  await tap('Save')
  await noPopup()
  const session = await theSession()
  expect(localInputValue(session.endedAt!)).toBe(localInputValue(plus(startedAt, 90)))
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1170, takenAt: session.endedAt }])
  expect(await screen.findByText('19h 30m')).toBeTruthy()
})

test('unanswered for 10 minutes in the background, the question becomes the check', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  await sessionStarted(241)
  render(<App />)
  expect((await popup()).textContent).toContain('Are you still playing?')
  vi.setSystemTime(Date.now() + 30 * MINUTE)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  await screen.findByLabelText('Stopped playing at')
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
