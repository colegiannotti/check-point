import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listAppFiles } from './plugin.ts'

let dir: string
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), text)
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'checkpoint-'))
  put('index.html', 'page')
  put('assets/a.js', 'code')
})
afterEach(() => rmSync(dir, { recursive: true }))

describe('listAppFiles', () => {
  it('lists every built file by its address', () => {
    put('icons/deep/i.png', 'icon')
    // "/" and not "/index.html": Cloudflare redirects that one, and a browser refuses a redirected page from a worker.
    expect(listAppFiles(dir, '').files).toEqual(['/', '/assets/a.js', '/icons/deep/i.png'])
  })

  it('leaves out the worker itself and files the host keeps to itself', () => {
    put('sw.js', 'worker')
    put('_headers', 'rules')
    put('.assetsignore', 'rules')
    expect(listAppFiles(dir, '').files).toEqual(['/', '/assets/a.js'])
  })

  it('gives the same version for the same files, whatever the last worker was', () => {
    const before = listAppFiles(dir, 'worker').version
    put('sw.js', 'worker')
    expect(listAppFiles(dir, 'worker').version).toBe(before)
  })

  it('gives a new version when a file, a name or the worker changes', () => {
    const versions = [listAppFiles(dir, 'worker').version, listAppFiles(dir, 'worker 2').version]
    put('index.html', 'page 2')
    versions.push(listAppFiles(dir, 'worker').version)
    put('new.txt', '')
    versions.push(listAppFiles(dir, 'worker').version)
    expect(new Set(versions).size).toBe(4)
  })
})
