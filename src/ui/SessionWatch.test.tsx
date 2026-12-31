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
    playthroughId: playthrough.id, startedAt, endedAt: null, endState: 'known', stillPlayingAt: null,
  })
  if (withClock) await repos.clockReadings.record({
    playthroughId: playthrough.id, sessionId: session.id, inGameMinutes: 1087, takenAt: startedAt, source: 'sessionStart',
  })
  return session
}

beforeEach(async () => {
  for (const g of await repos.games.list()) await repos.games.softDelete(g.id)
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

const popup = () => screen.findByRole('dialog')
const noPopup = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
const tap = async (name: string) => fireEvent.click(within(await popup()).getByRole('button', { name }))
/** Lets the double-tap guard after an answer run out. */
const pause = () => new Promise((r) => setTimeout(r, 450))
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
  await pause()
  await tap('I just stopped')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt, endState: 'known' })
  expect(await endReadings()).toEqual([])
})

test('after No, the in-game clock can show I stopped earlier', async () => {
  const { startedAt } = await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  await screen.findByRole('button', { name: 'I just stopped' })
  await pause()
  type(CLOCK, '19', '37') // 18:07 at the start
  await tap('Save')
  await noPopup()
  const endedAt = plus(startedAt, 90)
  expect(await theSession()).toMatchObject({ endedAt, endState: 'known' })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1177, takenAt: endedAt }])
})

test('opened after the deadline: closes the session, and asks again until it is checked', async () => {
  const { startedAt } = await sessionStarted(600)
  const first = render(<App />)
  expect((await popup()).textContent).toContain('Final Fantasy VII')
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 250), endState: 'unchecked' })
  first.unmount() // iOS killed the app

  render(<App />)
  await popup()
  expect(saveButton().disabled).toBe(true)
  await tap('Not sure')
  await noPopup()
  expect(await theSession()).toMatchObject({ endState: 'untimed' })
  expect(await endReadings()).toEqual([])
  // 18:07 at the start: none of the guessed 4h 10m is in the total.
  expect(await screen.findByText('18h 7m')).toBeTruthy()
  expect(screen.getByText('+ 1 untimed session')).toBeTruthy()

  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await popup()
  expect(await theSession()).toMatchObject({ endState: 'unchecked' })
})

const row = () => screen.findByRole('button', { name: /forgotten session/i })

test('Later leaves a row on Home, also after a reload, and the row opens the question again', async () => {
  const { startedAt } = await sessionStarted(600)
  const first = render(<App />)
  await tap('Later')
  await noPopup()
  expect((await row()).textContent).toContain('Final Fantasy VII')
  expect(await theSession()).toMatchObject({ endState: 'later' })
  first.unmount()

  render(<App />)
  const again = await row()
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('dialog')).toBeNull()

  fireEvent.click(again)
  await tap('Later') // still can't say
  await noPopup()
  await pause()
  fireEvent.click(await row())
  await popup()
  type(CLOCK, '19', '42')
  await tap('Save')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 95), endState: 'known' })
  await waitFor(() => expect(screen.queryByRole('button', { name: /forgotten session/i })).toBeNull())
})

test('several put off share one row, newest first; a double tap answers only one', async () => {
  const old = await sessionStarted(2000)
  await repos.sessions.autoCloseOverdue()
  const recent = await sessionStarted(600)
  await repos.sessions.autoCloseOverdue()
  render(<App />)
  const state = async (id: string) => (await repos.sessions.get(id))?.endState
  await tap('Later')
  await waitFor(async () => expect(await state(recent.id)).toBe('later'))
  // The next question is up, with its Later in the same place.
  await screen.findByText(/You’ve played since/)
  await tap('Later')
  await new Promise((r) => setTimeout(r, 50))
  expect(await state(old.id)).toBe('unchecked')

  await pause()
  await tap('Later')
  await noPopup()
  expect((await row()).textContent).toContain('2 forgotten sessions')
})

test("once I've played on, it asks only how long, because the clock can't tell", async () => {
  await sessionStarted(2000)
  await repos.sessions.autoCloseOverdue()
  const [playthrough] = await repos.playthroughs.list()
  await repos.sessions.end((await repos.sessions.start(playthrough.id)).id)
  render(<App />)
  await popup()
  expect(card(LENGTH)).toBeTruthy()
  expect(card(CLOCK)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Use the in-game clock' })).toBeNull()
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
  expect(await theSession()).toMatchObject({ endedAt, endState: 'known' })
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
  expect(await theSession()).toMatchObject({ endedAt: plus(startedAt, 120), endState: 'known' })
  expect(await endReadings()).toEqual([])
})

test('a clock lower than at the start also asks how long, and saves both', async () => {
  const { startedAt } = await sessionStarted(600)
  render(<App />)
  await popup()
  type(CLOCK, '17', '50')
  type(LENGTH, '1', '15')
  await pause()
  await tap('Save anyway')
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

test('Not sure never saves what I typed: not a clock time, a length, both, or half of one', async () => {
  const fills: [string, () => void][] = [
    ['clock', () => type(CLOCK, '19', '42')],
    ['length', () => {
      fireEvent.click(screen.getByRole('button', { name: 'Enter how long I played' }))
      type(LENGTH, '1', '30')
    }],
    ['both', () => {
      type(CLOCK, '17', '50')
      type(LENGTH, '1', '15')
    }],
    ['not a clock time', () => type(CLOCK, '19', '75')],
  ]
  for (const [what, fill] of fills) {
    const { id } = await sessionStarted(600)
    const view = render(<App />)
    await popup()
    fill()
    await tap('Not sure')
    await noPopup()
    expect((await repos.sessions.get(id))?.endState, what).toBe('untimed')
    expect(await endReadings(), what).toEqual([])
    view.unmount()
    await repos.sessions.softDelete(id)
    for (const r of await repos.clockReadings.list()) await repos.clockReadings.softDelete(r.id)
  }
})

test('Later and "I just stopped" save nothing I typed either', async () => {
  const { id } = await sessionStarted(242)
  render(<App />)
  await tap('No, I stopped')
  await screen.findByRole('button', { name: 'I just stopped' })
  const { endedAt } = await theSession()
  await pause()
  type(CLOCK, '19', '37')
  await tap('I just stopped')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt, endState: 'known' })
  expect(await endReadings()).toEqual([])

  await repos.sessions.update(id, { endState: 'unchecked' })
  await popup()
  await pause()
  type(CLOCK, '19', '37')
  await tap('Later')
  await noPopup()
  expect(await theSession()).toMatchObject({ endedAt, endState: 'later' })
  expect(await endReadings()).toEqual([])
})

test('the Save tap that brings up the length question does not also skip it', async () => {
  await sessionStarted(600)
  render(<App />)
  await popup()
  type(CLOCK, '17', '50') // lower than at the start; leaving the box asks how long, and warns
  await tap('Save anyway')
  await new Promise((r) => setTimeout(r, 50))
  expect(card(LENGTH)).toBeTruthy()
  expect(await theSession()).toMatchObject({ endState: 'unchecked' })
  await pause()
  await tap('Save anyway')
  await noPopup()
  expect(await theSession()).toMatchObject({ endState: 'untimed' })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1070 }])
})

test('0:30 after 18:07 is never saved without a warning first, however Save is reached', async () => {
  await sessionStarted(600)
  render(<App />)
  await popup()
  // Return on the keyboard: the boxes are never left.
  const boxes = within(screen.getByRole('group', { name: CLOCK }))
  fireEvent.change(boxes.getByRole('textbox', { name: 'Hours' }), { target: { value: '0' } })
  fireEvent.change(boxes.getByRole('textbox', { name: 'Minutes' }), { target: { value: '30' } })
  expect(screen.queryByRole('alert')).toBeNull() // not while typing
  await tap('Save')
  expect(screen.getByRole('alert').textContent).toContain(
    'Your last clock time was 18:07. Saving this changes your playtime from 18h 7m to 30m.',
  )
  expect(await endReadings()).toEqual([])
  // Another wrong time is a new question; a right one ends it.
  type(CLOCK, '88', '51')
  expect(screen.getByRole('alert').textContent).toContain('Is it a typo?')
  type(CLOCK, '19', '7')
  expect(screen.queryByRole('alert')).toBeNull()
  await pause()
  await tap('Save')
  await noPopup()
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 1147 }])
})

test('warns after an untimed session too, when the length was asked for first', async () => {
  const { id } = await sessionStarted(1200)
  await repos.sessions.autoCloseOverdue()
  await repos.sessions.markUntimed(id)
  const [playthrough] = await repos.playthroughs.list()
  await repos.sessions.create({ playthroughId: playthrough.id, startedAt: ago(600), endedAt: null, endState: 'known', stillPlayingAt: null })
  render(<App />)
  await popup()
  type(CLOCK, '0', '30')
  await tap('Save anyway') // the same tap that left the box
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(await endReadings()).toEqual([])
})

test("Save with only a clock time that can't give the length: total right, session untimed", async () => {
  const { startedAt } = await sessionStarted(600, false)
  render(<App />)
  await popup()
  expect(saveButton().disabled).toBe(true)
  type(CLOCK, '5', '0')
  expect(screen.getByText(/length stays unknown/)).toBeTruthy()
  await tap('Save')
  await noPopup()
  expect(await theSession()).toMatchObject({ endState: 'untimed' })
  expect(await endReadings()).toMatchObject([{ inGameMinutes: 300, takenAt: plus(startedAt, 250) }])
  expect(await screen.findByText('5h 0m')).toBeTruthy()
  expect(screen.queryByText(/^\+ .*untimed/)).toBeNull()
  expect(screen.getByText('Clock time saved')).toBeTruthy()
})

test('unanswered for 10 minutes in the background, the question becomes the check', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  await sessionStarted(241)
  render(<App />)
  expect((await popup()).textContent).toContain('Are you still playing?')
  vi.setSystemTime(Date.now() + 30 * MINUTE)
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  await screen.findByRole('button', { name: 'Not sure' })
  expect(await theSession()).toMatchObject({ endState: 'unchecked' })
})

test('an older unchecked session stays quiet on the stop screen, then asks after leaving it', async () => {
  const old = await sessionStarted(600)
  await repos.sessions.autoCloseOverdue()
  const [playthrough] = await repos.playthroughs.list()
  const session = await repos.sessions.start(playthrough.id)
  await repos.sessions.end(session.id)
  window.location.hash = `#/stop/${session.id}`
  render(<App />)
  await screen.findByRole('button', { name: 'Done' })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect((await repos.sessions.get(old.id))?.endState).toBe('unchecked')
  act(() => void (window.location.hash = '#/'))
  await popup()
})
