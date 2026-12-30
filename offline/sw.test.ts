// Runs the real offline/sw.js with a stand-in for the browser around it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { withFileList } from './plugin.ts'

const source = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8')
const SITE = 'https://checkpoint.test'

/** The browser's named caches: name -> path -> body. Shared by the versions under test, like on a phone. */
type Stored = Map<string, Map<string, string>>

function worker(version: string, files: string[], stored: Stored, server: Record<string, string>) {
  const fetched: { path: string; cache: string }[] = []
  const network = vi.fn(async (request: { url: string; cache?: string }) => {
    const path = new URL(request.url).pathname
    fetched.push({ path, cache: request.cache ?? 'default' })
    if (!(path in server)) return { ok: false, body: '404' }
    return { ok: true, body: server[path] }
  })
  class FakeRequest {
    url: string
    cache: string
    constructor(path: string, init?: { cache?: string }) {
      this.url = new URL(path, SITE).href
      this.cache = init?.cache ?? 'default'
    }
  }
  const openCache = (name: string) => {
    if (!stored.has(name)) stored.set(name, new Map())
    const cache = stored.get(name)!
    return {
      // Like the real one: everything, or nothing and an error.
      async addAll(requests: FakeRequest[]) {
        const answers = await Promise.all(requests.map(async (r) => ({ r, a: await network(r) })))
        if (answers.some(({ a }) => !a.ok)) throw new TypeError('addAll failed')
        for (const { r, a } of answers) cache.set(new URL(r.url).pathname, a.body)
      },
      async match(request: string | { url: string }) {
        const url = new URL(typeof request === 'string' ? request : request.url, SITE)
        const body = cache.get(url.pathname)
        return body === undefined ? undefined : { ok: true, body }
      },
    }
  }
  const listeners: Record<string, (event: unknown) => void> = {}
  const skipWaiting = vi.fn()
  const self = {
    location: { origin: SITE },
    addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
    skipWaiting,
  }
  runInNewContext(withFileList(source, { version, files }), {
    self,
    URL,
    Request: FakeRequest,
    fetch: network,
    caches: {
      open: async (name: string) => openCache(name),
      keys: async () => [...stored.keys()],
      delete: async (name: string) => stored.delete(name),
    },
  })
  const lifecycle = async (type: string) => {
    let work: Promise<unknown> = Promise.resolve()
    listeners[type]({ waitUntil: (p: Promise<unknown>) => (work = p) })
    await work
  }
  return {
    fetched,
    skipWaiting,
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    message: (data: unknown) => listeners.message({ data }),
    /** The body the page gets, or 'not handled' when the worker leaves it to the browser. */
    async get(url: string, init: { method?: string; mode?: string } = {}) {
      let answer: Promise<{ body: string }> | undefined
      listeners.fetch({
        request: { url: new URL(url, SITE).href, method: init.method ?? 'GET', mode: init.mode ?? 'cors' },
        respondWith: (p: Promise<{ body: string }>) => (answer = p),
      })
      return answer === undefined ? 'not handled' : (await answer).body
    },
  }
}

const FILES = ['/', '/assets/a.js']
const server = () => ({ '/': 'page 1', '/assets/a.js': 'code 1' }) as Record<string, string>

describe('the offline worker', () => {
  it('answers from its own copy, without the network', async () => {
    const sw = worker('v1', FILES, new Map(), server())
    await sw.install()
    sw.fetched.length = 0
    expect(await sw.get('/', { mode: 'navigate' })).toBe('page 1')
    expect(await sw.get('/?from=icon', { mode: 'navigate' })).toBe('page 1')
    expect(await sw.get('/assets/a.js')).toBe('code 1')
    expect(sw.fetched).toEqual([])
  })

  it("copies from the server, not from the browser's own cache, which may hold an older file", async () => {
    const sw = worker('v1', FILES, new Map(), server())
    await sw.install()
    expect(sw.fetched).toEqual(FILES.map((path) => ({ path, cache: 'reload' })))
  })

  it('fails to install when a file is missing, so a half copy is never used', async () => {
    const sw = worker('v1', FILES, new Map(), { '/': 'page 1' })
    await expect(sw.install()).rejects.toThrow()
  })

  it('goes to the network for a file it has no copy of', async () => {
    const sw = worker('v1', FILES, new Map(), { ...server(), '/other.txt': 'other' })
    await sw.install()
    expect(await sw.get('/other.txt')).toBe('other')
  })

  it('goes to the network when the copy is gone', async () => {
    const stored: Stored = new Map()
    const sw = worker('v1', FILES, stored, server())
    await sw.install()
    stored.clear()
    expect(await sw.get('/', { mode: 'navigate' })).toBe('page 1')
  })

  it('leaves other sites, and anything that sends data, to the browser', async () => {
    const sw = worker('v1', FILES, new Map(), server())
    await sw.install()
    expect(await sw.get('https://images.test/')).toBe('not handled')
    expect(await sw.get('/', { method: 'POST' })).toBe('not handled')
  })
})

describe('a new version', () => {
  async function both() {
    const stored: Stored = new Map([['not-ours', new Map()]])
    const v1 = worker('v1', FILES, stored, server())
    await v1.install()
    await v1.activate()
    const v2 = worker('v2', ['/', '/assets/b.js'], stored, { '/': 'page 2', '/assets/b.js': 'code 2' })
    await v2.install()
    return { stored, v1, v2 }
  }

  it('leaves the running version its own files until it takes over', async () => {
    const { v1, v2 } = await both()
    expect(v2.skipWaiting).not.toHaveBeenCalled()
    expect(await v1.get('/', { mode: 'navigate' })).toBe('page 1')
    expect(await v1.get('/assets/a.js')).toBe('code 1')
  })

  it('removes the old copy, and nothing else, when it takes over', async () => {
    const { stored, v2 } = await both()
    await v2.activate()
    expect(await v2.get('/', { mode: 'navigate' })).toBe('page 2')
    expect(stored.size).toBe(2)
    expect(stored.has('not-ours')).toBe(true)
  })

  it('takes over at once only when the page asks', async () => {
    const { v2 } = await both()
    v2.message('something else')
    expect(v2.skipWaiting).not.toHaveBeenCalled()
    v2.message('take-over')
    expect(v2.skipWaiting).toHaveBeenCalledTimes(1)
  })
})
