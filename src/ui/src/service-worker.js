/// <reference types="@sveltejs/kit" />
import { build, files, version } from '$service-worker'

// SvelteKit bundles this file automatically and registers it for us; `build` is the
// hashed app bundle and `files` is everything in static/. The cache name carries the
// build version, so a new deploy never serves a stale shell.
const CACHE = `ave-cache-${version}`
const PRECACHE = [...build, ...files]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // The API is the live state of the machine doing the work — clips being uploaded,
  // edits in flight. Caching any of it would show the user a stale library, so it
  // goes straight to the network and never touches the cache.
  if (url.pathname.startsWith('/api/')) return

  event.respondWith(handle(event))
})

async function handle(event) {
  const url = new URL(event.request.url)
  const cache = await caches.open(CACHE)

  // Immutable build assets: cache first, they are content-hashed.
  if (PRECACHE.includes(url.pathname)) {
    const hit = await cache.match(url.pathname)
    if (hit) return hit
  }

  // Everything else (navigations, the SPA fallback): network first so a running
  // server always wins, falling back to the cached shell when offline.
  try {
    const response = await fetch(event.request)
    if (response.ok && response.type === 'basic') {
      cache.put(event.request, response.clone())
    }
    return response
  } catch (err) {
    const hit = await cache.match(event.request)
    if (hit) return hit
    // A navigation with nothing cached for that exact URL still resolves to the
    // SPA shell, which is what adapter-static serves for every route anyway.
    if (event.request.mode === 'navigate') {
      const shell = await cache.match('/')
      if (shell) return shell
    }
    throw err
  }
}
