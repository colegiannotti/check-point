// The service worker: a small script the browser keeps between the app and the
// network. It answers requests for the app's own files from a copy on the
// phone, so Checkpoint opens without internet (P2.12). It never touches the
// journal, which is in IndexedDB.
//
// Plain JavaScript, because the browser runs this file as it is. The build puts
// one line above it, `self.APP = { version, files }` (see plugin.ts), and saves
// it as dist/sw.js. Any changed file gives a changed line, and that is how a
// browser notices a new version.
//
// Life of a version:
//   install   copy every file into this version's own cache: all of them, or it fails
//   (waiting) an older version is still running the app; its copy is left alone
//   activate  the app was fully closed, or I tapped Reload: remove the older copies

const PREFIX = 'checkpoint-files-'
const CACHE = PREFIX + self.APP.version

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own cache, which could hold an older file.
  const requests = self.APP.files.map((file) => new Request(file, { cache: 'reload' }))
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))),
    ),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'take-over') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(answer(request))
})

async function answer(request) {
  const cache = await caches.open(CACHE)
  // ignoreSearch: "/?anything" is still the app. ignoreVary: a file is the same
  // file however the browser asks for it.
  const copy = await cache.match(request, { ignoreSearch: true, ignoreVary: true })
  return copy ?? fetch(request)
}
