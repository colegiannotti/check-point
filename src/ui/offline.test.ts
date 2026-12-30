import { describe, expect, it, vi } from 'vitest'
import { createOffline } from './offline'

// Stand-ins for the browser's service worker objects. Tests move a worker
// through its states the way the browser does.
class FakeWorker extends EventTarget {
  postMessage = vi.fn()
}
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  active: FakeWorker | null = null
  update = vi.fn(async () => {})
  /** A download starts. */
  found() {
    const worker = (this.installing = new FakeWorker())
    this.dispatchEvent(new Event('updatefound'))
    return worker
  }
  move(worker: FakeWorker, to: 'waiting' | 'active' | 'gone') {
    for (const slot of ['installing', 'waiting'] as const) if (this[slot] === worker) this[slot] = null
    if (to !== 'gone') this[to] = worker
    worker.dispatchEvent(new Event('statechange'))
  }
}

function setup(registration = new FakeRegistration()) {
  const register = vi.fn(async () => registration)
  const reload = vi.fn()
  const offline = createOffline({ container: { register } as unknown as ServiceWorkerContainer, reload })
  return { registration, register, reload, offline }
}
/** A phone that already has version 1. */
function installed() {
  const registration = new FakeRegistration()
  registration.active = new FakeWorker()
  return setup(registration)
}

describe('works offline', () => {
  it('is off until started, and where the browser has no service workers', async () => {
    expect(setup().offline.get().copy).toBe('off')
    const offline = createOffline({ container: undefined, reload: vi.fn() })
    await offline.check()
    expect(offline.get().copy).toBe('off')
  })

  it('goes from getting ready to ready on the first visit, with no "new version"', async () => {
    const { registration, offline } = setup()
    const worker = registration.found()
    await offline.check()
    expect(offline.get()).toEqual({ copy: 'gettingReady', updateReady: false })
    registration.move(worker, 'waiting')
    expect(offline.get()).toEqual({ copy: 'gettingReady', updateReady: false })
    registration.move(worker, 'active')
    expect(offline.get()).toEqual({ copy: 'ready', updateReady: false })
  })

  it('says so when the first download fails, and tries again on the next check', async () => {
    const { registration, register, offline } = setup()
    const worker = registration.found()
    await offline.check()
    registration.move(worker, 'gone')
    expect(offline.get().copy).toBe('missing')

    register.mockRejectedValueOnce(new TypeError('no internet'))
    await offline.check()
    expect(offline.get().copy).toBe('missing')

    registration.move(registration.found(), 'active')
    await offline.check()
    expect(offline.get().copy).toBe('ready')
  })

  it('stays ready when a check fails because the phone is offline', async () => {
    const { registration, offline } = installed()
    registration.update.mockRejectedValue(new TypeError('no internet'))
    await offline.check()
    expect(offline.get()).toEqual({ copy: 'ready', updateReady: false })
  })
})

describe('a new version', () => {
  async function waiting() {
    const all = installed()
    await all.offline.check()
    const worker = all.registration.found()
    return { ...all, worker }
  }

  it('looks for one on every check', async () => {
    const { registration, offline } = installed()
    await offline.check()
    await offline.check()
    expect(registration.update).toHaveBeenCalledTimes(2)
  })

  it('is offered once it is completely downloaded', async () => {
    const { registration, offline, worker } = await waiting()
    expect(offline.get().updateReady).toBe(false)
    registration.move(worker, 'waiting')
    expect(offline.get()).toEqual({ copy: 'ready', updateReady: true })
  })

  it('is offered when it was already waiting at launch', async () => {
    const { registration, offline } = installed()
    registration.waiting = new FakeWorker()
    await offline.check()
    expect(offline.get().updateReady).toBe(true)
  })

  it('reloads only after I ask, once the new version has taken over', async () => {
    const { registration, offline, reload, worker } = await waiting()
    registration.move(worker, 'waiting')
    expect(worker.postMessage).not.toHaveBeenCalled()
    offline.applyUpdate()
    expect(worker.postMessage).toHaveBeenCalledWith('take-over')
    expect(reload).not.toHaveBeenCalled()
    registration.move(worker, 'active')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('never reloads by itself, also when another tab took the new version', async () => {
    const { registration, offline, reload, worker } = await waiting()
    registration.move(worker, 'waiting')
    registration.move(worker, 'active')
    expect(reload).not.toHaveBeenCalled()
    expect(offline.get().updateReady).toBe(false)
  })
})

describe('telling the screens', () => {
  it('calls back on a change only, until unsubscribed', async () => {
    const { registration, offline } = installed()
    const listener = vi.fn()
    const stop = offline.subscribe(listener)
    await offline.check()
    expect(listener).toHaveBeenCalledTimes(1)
    const same = offline.get()
    await offline.check()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(offline.get()).toBe(same)
    stop()
    registration.move(registration.found(), 'waiting')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
