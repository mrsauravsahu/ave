/**
 * Server registry. Several backends can be listed, but at most one of each type is
 * connected: a "server" (a Mac or homelab box that does the work) and an
 * "on-device" server (the phone's own, a file source for its camera roll). The
 * type comes from the server's /health. Every request goes to the connected
 * server, the gallery to the connected on-device one, and the app gates
 * navigation on there being a server.
 *
 * Kept as a Svelte 5 rune module (`servers.svelte.ts`) so the layout reacts the
 * moment a server is added, removed, or tested — no store subscription and no
 * page reload.
 */

import { SERVER_OFF } from '$lib/api'

export type ServerType = 'server' | 'on-device'

export interface AveServer {
  /** Stable id for keyed rendering and future per-server state. */
  id: string
  /** Normalised origin, e.g. `http://192.168.200.229:3000`. For the default
   *  (same-origin) server this is the origin the UI was served from. */
  url: string
  /**
   * True for the server that shares the UI's origin. Same-origin requests are
   * made with relative paths (so the reverse proxy on the deployed host, and
   * the Vite `/api` proxy in dev, both keep working); cross-origin ones use the
   * absolute `url`.
   */
  sameOrigin: boolean
  /** What /health said it is: `null` until tested. A server too old to say is a "server". */
  type: ServerType | null
  /** Last health result. `null` until tested. */
  status: 'ok' | 'fail' | null
  /** `{ app, version }` from a successful /health. */
  app: string | null
  version: string | null
  /** Whether it has the AI features on (`features.ai` in /health); they are off by default. */
  ai?: boolean
}

/** What a server that answers says about itself on /health. */
export interface ServerDetails {
  url: string
  sameOrigin: boolean
  type: ServerType
  app: string
  version: string
  ai: boolean
}

const LIST_KEY = 'ave.servers'
/** Id of the connected server, or SERVER_OFF. */
const CONNECTED_KEY = 'ave.connectedServer'
/** Id of the connected on-device server, or SERVER_OFF. */
const CONNECTED_DEVICE_KEY = 'ave.connectedDevice'
/** Its address, which api.ts reads for the gallery. */
const DEVICE_URL_KEY = 'ave.connectedDeviceUrl'
const LEGACY_KEY = 'ave.serverUrl'

/** The UI's own origin, e.g. `https://ave.mrsauravsahu.in` or `http://localhost:5173`. */
export function originOf(): string {
  if (typeof window === 'undefined') return ''
  return window.location.origin
}

export function normalizeUrl(input: string): string {
  const t = input.trim().replace(/\/$/, '')
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `http://${t}`
}

// crypto.randomUUID needs a secure context. On a plain-HTTP LAN origin it is
// undefined, and the id only has to be unique within one browser, so fall back.
function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `srv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function makeServer(url: string, sameOrigin: boolean): AveServer {
  return { id: newId(), url, sameOrigin, type: null, status: null, app: null, version: null }
}

function load(): AveServer[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LIST_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
    // Migrate the single-address key written by earlier builds.
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy && legacy !== SERVER_OFF) {
      const url = normalizeUrl(legacy)
      return url ? [makeServer(url, url === originOf())] : []
    }
  } catch {
    /* a corrupt entry falls back to the default below */
  }
  // Nothing stored: default to the server on the UI's own origin. On
  // ave.mrsauravsahu.in that is the reverse proxy in front of the API; in dev
  // it is the Vite `/api` proxy. Either way the app works with zero setup.
  return [makeServer(originOf(), true)]
}

/** The stored servers. Mutate through the helpers below, not in place. */
export const servers = $state<AveServer[]>(load())

const slotOf = (s: AveServer): Slot => (s.type === 'on-device' ? 'device' : 'server')
type Slot = 'server' | 'device'

/** The id connected in a slot, or null when that connection is turned off. */
function loadConnected(slot: Slot): string | null {
  if (typeof window === 'undefined') return null
  const stored = localStorage.getItem(slot === 'server' ? CONNECTED_KEY : CONNECTED_DEVICE_KEY)
  if (stored === SERVER_OFF) return null
  const mine = servers.filter((s) => slotOf(s) === slot)
  if (stored && mine.some((s) => s.id === stored)) return stored
  // An on-device server is only ever connected on purpose.
  if (slot === 'device') return null
  // Never chosen: what earlier builds used, the first that last answered.
  return (mine.find((s) => s.status === 'ok') ?? mine[0])?.id ?? null
}

const connected = $state<Record<Slot, string | null>>({
  server: loadConnected('server'),
  device: loadConnected('device'),
})
// A stored result says nothing about now.
for (const s of servers) s.status = null

/** The one server requests go to, or undefined when none is connected. */
export function activeServer(): AveServer | undefined {
  return servers.find((s) => s.id === connected.server)
}

/** Whether the connected server has the AI features on. Kept from the last probe, so a reload does not flicker. */
export function aiEnabled(): boolean {
  return activeServer()?.ai === true
}

/** The one on-device server the gallery reads, or undefined when none is connected. */
export function activeDevice(): AveServer | undefined {
  return servers.find((s) => s.id === connected.device)
}

function persist() {
  if (typeof window === 'undefined') return
  if (servers.length) localStorage.setItem(LIST_KEY, JSON.stringify(servers))
  else localStorage.removeItem(LIST_KEY)
  const active = activeServer()
  localStorage.setItem(CONNECTED_KEY, active?.id ?? SERVER_OFF)
  const device = activeDevice()
  localStorage.setItem(CONNECTED_DEVICE_KEY, device?.id ?? SERVER_OFF)
  if (device) localStorage.setItem(DEVICE_URL_KEY, device.url)
  else localStorage.removeItem(DEVICE_URL_KEY)
  // api.ts reads this key for the request base. A same-origin server is left out
  // so api.ts keeps using relative paths (and the proxy hop).
  if (!active) localStorage.setItem(LEGACY_KEY, SERVER_OFF)
  else if (active.sameOrigin) localStorage.removeItem(LEGACY_KEY)
  else localStorage.setItem(LEGACY_KEY, active.url)
}

/**
 * Connect to one server, which disconnects the other of its type, or to none of
 * that type with null (and the slot to turn off). The page reloads: everything on
 * it came from the servers it was connected to.
 */
export function connectServer(id: string | null, slot: Slot = 'server') {
  const target = id === null ? undefined : servers.find((s) => s.id === id)
  if (id !== null && !target) return
  const into = target ? slotOf(target) : slot
  if (id === connected[into]) return
  connected[into] = id
  persist()
  window.location.reload()
}

/** List a server that has answered, or give back the one already listed at its address. */
export function addServer(found: ServerDetails): AveServer {
  const existing = servers.find((s) => s.url === found.url)
  if (existing) return existing
  servers.push({ ...makeServer(found.url, found.sameOrigin), ...found, status: 'ok' })
  persist()
  // The listed one: its state lives on the list's proxy, not on the object pushed.
  return servers[servers.length - 1]
}

export function removeServer(id: string) {
  const i = servers.findIndex((s) => s.id === id)
  if (i !== -1) servers.splice(i, 1)
  // Removing a connected one leaves none of its type connected, not a silent switch.
  if (id === connected.server) connectServer(null, 'server')
  else if (id === connected.device) connectServer(null, 'device')
  else persist()
}

/**
 * The path every server answers on. Same-origin clients use the relative form so
 * the reverse proxy / dev proxy handles the hop; a stored remote uses its own
 * host. Both hit the API prefix, which `src/server/index.js` mounts at `/api/health`.
 */
function healthUrl(url: string, sameOrigin: boolean): string {
  return sameOrigin ? '/api/health' : `${url}/api/health`
}

const HEALTH_TIMEOUT_MS = 8000

/** Ask the server at an address about itself, without listing it. Null when nothing answers. */
export async function probeServer(url: string, sameOrigin = url === originOf()): Promise<ServerDetails | null> {
  // An address nothing answers on can hang for minutes; do not leave the app waiting.
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), HEALTH_TIMEOUT_MS)
  try {
    const r = await fetch(healthUrl(url, sameOrigin), { cache: 'no-store', signal: abort.signal })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const data = await r.json()
    return {
      url,
      sameOrigin,
      type: data.type === 'on-device' ? 'on-device' : 'server',
      app: data.app ?? 'ave',
      version: data.version ?? '-',
      ai: data.features?.ai === true,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Probe one listed server and record the result on it. */
export async function testServer(id: string): Promise<AveServer | null> {
  const server = servers.find((s) => s.id === id)
  if (!server) return null
  const found = await probeServer(server.url, server.sameOrigin)
  if (found) {
    const was = slotOf(server)
    server.type = found.type
    server.status = 'ok'
    // Learning the type can move it: the on-device one was filed as a server
    // until now. Keep the connection, in its own slot, if that slot is free.
    const now = slotOf(server)
    if (now !== was && connected[was] === server.id) {
      connected[was] = null
      if (!connected[now]) connected[now] = server.id
    }
    server.app = found.app
    server.version = found.version
    server.ai = found.ai
  } else {
    server.status = 'fail'
    server.app = null
    server.version = null
  }
  persist()
  return server
}

let initialized = false

/**
 * Probe the connected server once per page load, so Settings opens with its live
 * status. The others are left alone until they are tested or picked. Safe to call
 * from several places, it only runs once.
 */
export async function initServers(): Promise<void> {
  if (initialized) return
  initialized = true
  // Write the connected servers' addresses before the first request reads them.
  persist()
  const device = activeDevice()
  if (device) testServer(device.id)
  const active = activeServer()
  if (active) await testServer(active.id)
}
