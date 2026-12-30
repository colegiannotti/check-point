// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Offline, OfflineState } from '../offline'
import { DeviceSection } from './DeviceSection'
import { UpdateRow } from './UpdateRow'

afterEach(cleanup)

function fakeOffline(first: OfflineState) {
  let state = first
  const listeners = new Set<() => void>()
  const offline: Offline = {
    get: () => state,
    subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
    check: async () => {},
    applyUpdate: vi.fn(),
  }
  const change = (next: OfflineState) =>
    act(() => {
      state = next
      for (const l of listeners) l()
    })
  return { offline, change }
}

describe('UpdateRow', () => {
  it('appears when a new version is ready, and Reload switches to it', () => {
    const { offline, change } = fakeOffline({ copy: 'ready', updateReady: false })
    render(<UpdateRow offline={offline} />)
    expect(screen.queryByText('New version ready')).toBeNull()
    change({ copy: 'ready', updateReady: true })
    expect(screen.getByText('New version ready')).toBeTruthy()
    expect(offline.applyUpdate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(offline.applyUpdate).toHaveBeenCalledTimes(1)
  })
})

describe('DeviceSection', () => {
  const value = (name: string) => screen.getByText(name).nextElementSibling?.textContent

  it('shows both as they become true', async () => {
    const { offline, change } = fakeOffline({ copy: 'gettingReady', updateReady: false })
    render(<DeviceSection offline={offline} protect={async () => 'protected'} />)
    expect(value('Works offline')).toBe('Getting ready…')
    change({ copy: 'ready', updateReady: false })
    expect(value('Works offline')).toBe('Yes')
    await screen.findByText('Storage protected')
    await vi.waitFor(() => expect(value('Storage protected')).toBe('Yes'))
    expect(screen.queryByText(/keep a backup/)).toBeNull()
  })

  it('says what to do about it when they are not', async () => {
    const { offline } = fakeOffline({ copy: 'missing', updateReady: false })
    render(<DeviceSection offline={offline} protect={async () => 'notProtected'} />)
    expect(value('Works offline')).toBe('Not yet')
    expect(screen.getByText(/Open the app with internet/)).toBeTruthy()
    expect(await screen.findByText(/keep a backup somewhere else/)).toBeTruthy()
    expect(value('Storage protected')).toBe('No')
  })
})
