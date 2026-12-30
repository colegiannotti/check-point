// Build step: writes dist/sw.js, the service worker plus the list of files it
// must copy to the phone. The list is read from dist/ after the build, so a new
// file is in it by itself.

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Plugin } from 'vite'

export interface AppFiles {
  /** Changes when any file, file name or the worker changes; the same otherwise. */
  version: string
  /** Addresses, e.g. "/assets/index-abc.js". */
  files: string[]
}

const WORKER_FILE = 'sw.js'

export function listAppFiles(dir: string, workerSource: string): AppFiles {
  const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    // Windows writes folders with "\".
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    // Files starting with "_" or "." are settings for the host (like _headers).
    // It doesn't serve them, and one missing file would stop the whole install.
    .filter((path) => path !== WORKER_FILE && !/^[_.]/.test(path))
    .sort()

  const hash = createHash('sha256').update(workerSource)
  for (const path of paths) hash.update(`\0${path}\0`).update(readFileSync(join(dir, path)))

  return {
    version: hash.digest('hex').slice(0, 12),
    // Cloudflare redirects /index.html to /, and a browser refuses to open a
    // page that a worker answers with a redirect.
    files: paths.map((path) => (path === 'index.html' ? '/' : `/${path}`)).sort(),
  }
}

export function withFileList(workerSource: string, list: AppFiles): string {
  return `self.APP = ${JSON.stringify(list)}\n${workerSource}`
}

export function offline(): Plugin {
  return {
    name: 'checkpoint-offline',
    apply: 'build',
    writeBundle({ dir }) {
      const workerSource = readFileSync(join(import.meta.dirname, WORKER_FILE), 'utf8')
      writeFileSync(join(dir!, WORKER_FILE), withFileList(workerSource, listAppFiles(dir!, workerSource)))
    },
  }
}
