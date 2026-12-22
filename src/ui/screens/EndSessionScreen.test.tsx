// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getAppData } from '../../data'
import App from '../App'

const { repos } = getAppData()
const MINUTE = 60_000
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString()

/** FF7 at 18:07 when a session started 42 minutes ago: it should read 18:49 now. */
beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
  const game = await repos.games.create({
    title: 'Final Fantasy VII', coverArtUrl: null, stage: 'backlog', upNextPosition: null, releaseDate: null, dayOne: false,
    completionGoal: 'none', trophyProgressPercent: null, missableNotes: '', reviewText: '', tier: null,
  })
  await repos.games.startPlaying(game.id)
  const [playthrough] = await repos.playthroughs.list()
  const startedAt = ago(42)
  const session = await repos.sessions.create({
    playthroughId: playthrough.id, startedAt, endedAt: null, autoClosed: false, stillPlayingAt: null,
  })
  await repos.clockReadings.create({
    playthroughId: playthrough.id, sessionId: session.id, inGameMinutes: 1087, takenAt: startedAt, source: 'sessionStart',
  })
  window.location.hash = '#/'
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

const endReadings = async () => (await repos.clockReadings.list()).filter((r) => r.source === 'sessionEnd')
const endButton = () => screen.findByRole('button', { name: 'End session' })

test('End on Home opens the prompt and saves nothing; confirming saves the end and clock, and playtime updates', async () => {
  render(<App />)
  fireEvent.click(await endButton())
  const minutes = (await screen.findByRole('textbox', { name: 'Minutes' })) as HTMLInputElement
  expect(minutes.value).toBe('49')
  expect(await repos.sessions.list()).toMatchObject([{ endedAt: null }])

  fireEvent.change(minutes, { target: { value: '55' } })
  fireEvent.click(await endButton())
  await screen.findByRole('button', { name: 'Start session' })
  const [session] = await repos.sessions.list()
  expect(session.endedAt).not.toBeNull()
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1135, sessionId: session.id, takenAt: session.endedAt }])
  expect(screen.getByText('18h 55m')).toBeTruthy()
  expect(screen.getByText('Session ended · 42m')).toBeTruthy()
  expect(screen.queryByText('Session live')).toBeNull()
})

test('the end time is when the screen opened, not when it was confirmed', async () => {
  window.location.hash = '#/end-session'
  render(<App />)
  await screen.findByRole('textbox', { name: 'Hours' })
  const opened = Date.now()
  vi.useFakeTimers({ toFake: ['Date'], now: opened + 20 * MINUTE })
  fireEvent.click(screen.getByRole('button', { name: 'End session' }))
  await screen.findByRole('button', { name: 'Start session' })
  const [session] = await repos.sessions.list()
  expect(Date.parse(session.endedAt!)).toBeLessThanOrEqual(opened)
})

test('holding End ends right away with no clock time, and Undo resumes the session', async () => {
  render(<App />)
  const button = await endButton()
  fireEvent.pointerDown(button)
  await screen.findByRole('button', { name: 'Start session' })
  fireEvent.pointerUp(button)
  fireEvent.click(button) // lands on what is now Start; must not open its prompt
  expect(window.location.hash).toBe('#/')
  expect((await repos.sessions.list())[0].endedAt).not.toBeNull()
  expect(await endReadings()).toHaveLength(0)

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  await endButton()
  expect(await repos.sessions.list()).toMatchObject([{ endedAt: null, autoClosed: false }])
})

test('Home shows the live strip, and it and the playtime move on when a minute passes', async () => {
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

test('opened with no session running, it says so', async () => {
  const [session] = await repos.sessions.list()
  await repos.sessions.end(session.id)
  window.location.hash = '#/end-session'
  render(<App />)
  expect(await screen.findByText(/No session is running/)).toBeTruthy()
})
