// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AutoBackup, AutoBackupStatus } from '../../data'
import { startAutoBackup } from '../autoBackup'
import { ToastProvider } from '../toast'
import { AutoBackupRow } from './AutoBackupRow'
import { AutoBackupSection } from './AutoBackupSection'

afterEach(cleanup)

const now = '2026-12-30T18:00:00.000Z'
const idle: AutoBackupStatus = {
  connected: false, connectUrl: null, lastBackupAt: null, owedSince: null, refused: false, running: false, problem: null,
}
function fake(first: Partial<AutoBackupStatus> = {}) {
  let status = { ...idle, ...first }
  const listeners = new Set<() => void>()
  const undo = vi.fn()
  const change = (next: Partial<AutoBackupStatus>) =>
    act(() => {
      status = { ...status, ...next }
      for (const l of listeners) l()
    })
  const backup = {
    get: () => status,
    subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
    startConnecting: vi.fn(async () => change({ connectUrl: 'https://dropbox.test/approve' })),
    cancelConnecting: vi.fn(() => change({ connectUrl: null })),
    finishConnecting: vi.fn(async (_code: string) => change({ connected: true, connectUrl: null })),
    disconnect: vi.fn(() => undo),
    run: vi.fn<AutoBackup['run']>(async () => 'saved'),
    watchJournal: vi.fn(() => () => {}),
  } satisfies AutoBackup
  return { backup, change, undo }
}
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const show = (backup: AutoBackup) => render(<ToastProvider><AutoBackupSection backup={backup} /></ToastProvider>)

describe('AutoBackupSection', () => {
  it('connects in two steps: open Dropbox, paste the code', async () => {
    const { backup } = fake()
    show(backup)
    fireEvent.click(button('Connect Dropbox'))
    const link = await screen.findByRole('link', { name: 'Open Dropbox' })
    expect(link.getAttribute('href')).toBe('https://dropbox.test/approve')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(button('Connect').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Code from Dropbox'), { target: { value: 'abc' } })
    fireEvent.click(button('Connect'))
    expect(await screen.findByText('Dropbox connected')).toBeTruthy()
    expect(backup.finishConnecting).toHaveBeenCalledWith('abc')
    expect(button('Back up now')).toBeTruthy()
  })

  it('says why a code did not work, and lets me try again', async () => {
    const { backup } = fake({ connectUrl: 'https://dropbox.test/approve' })
    backup.finishConnecting.mockRejectedValueOnce(new Error('Get a new code'))
    show(backup)
    fireEvent.change(screen.getByLabelText('Code from Dropbox'), { target: { value: 'old' } })
    fireEvent.click(button('Connect'))
    expect((await screen.findByRole('alert')).textContent).toBe('Get a new code')
    expect(button('Connect').disabled).toBe(false)
  })

  it('shows when the last backup was, and backs up when asked', async () => {
    const { backup, change } = fake({ connected: true, lastBackupAt: now })
    show(backup)
    expect(screen.getByText(/^Last backup: \w+, Dec 30/)).toBeTruthy()
    fireEvent.click(button('Back up now'))
    expect(backup.run).toHaveBeenCalledWith({ force: true })
    expect(await screen.findByText('Backup saved')).toBeTruthy()
    change({ running: true })
    expect(screen.getByText('Backing up…')).toBeTruthy()
    expect(button('Back up now').disabled).toBe(true)
  })

  it('shows what went wrong next to the last good backup', () => {
    const { backup } = fake({ connected: true, lastBackupAt: now, problem: 'Your Dropbox is full.' })
    show(backup)
    expect(screen.getByRole('alert').textContent).toBe('Your Dropbox is full.')
    expect(screen.getByText(/^Last backup:/)).toBeTruthy()
  })

  it('offers to connect again when Dropbox refused, even after a restart', () => {
    const { backup } = fake({ connected: true, refused: true })
    show(backup)
    expect(screen.getByRole('alert').textContent).toMatch(/Connect it again/)
    expect(button('Connect again')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Back up now' })).toBeNull()
  })

  it('disconnects with an undo', async () => {
    const { backup, undo } = fake({ connected: true, lastBackupAt: now })
    show(backup)
    fireEvent.click(button('Disconnect'))
    expect(backup.disconnect).toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(undo).toHaveBeenCalled()
  })
})

describe('AutoBackupRow', () => {
  it('is there only while I need to do something, and not while a backup runs', () => {
    const { backup, change } = fake({ connected: true, lastBackupAt: '2026-12-20T18:00:00.000Z' })
    render(<AutoBackupRow backup={backup} now={now} />)
    expect(screen.queryByRole('link')).toBeNull()
    change({ owedSince: '2026-12-26T18:00:00.000Z' })
    expect(screen.getByText('Last backup was 1 week ago')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('#/settings')
    change({ running: true })
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('startAutoBackup', () => {
  it('backs up at launch, when I leave or come back, and when the internet returns', async () => {
    const { backup } = fake({ connected: true })
    const stop = startAutoBackup(backup)
    expect(backup.watchJournal).toHaveBeenCalledTimes(1)
    expect(backup.run).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(backup.run).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(backup.run).toHaveBeenCalledTimes(3))
    stop()
    window.dispatchEvent(new Event('online'))
    expect(backup.run).toHaveBeenCalledTimes(3)
  })
})
