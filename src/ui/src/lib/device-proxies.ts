/// <reference lib="dom.asynciterable" />
// Proxies kept on this device, so the editor preview plays from local disk instead
// of streaming from the server. They live in the browser's own file system (OPFS):
// a download streams to disk, and a File read back seeks without being loaded.
//
// proxies/<server>/<project>/<version>.mp4 - the version names the exact source the
// proxy was made from, so a changed source never plays an old copy.

import { proxyFileUrl, serverKey, type SourceProxy } from '$lib/api'

const ROOT = 'proxies'

/** False on plain HTTP (other than localhost) and in browsers that cannot write there. */
export function canKeepProxies(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.storage?.getDirectory &&
    typeof FileSystemFileHandle !== 'undefined' &&
    'createWritable' in FileSystemFileHandle.prototype
  )
}

const missing = (e: unknown) => e instanceof DOMException && e.name === 'NotFoundError'

async function projectDir(project: string, create: boolean): Promise<FileSystemDirectoryHandle | null> {
  try {
    let dir = await navigator.storage.getDirectory()
    for (const part of [ROOT, encodeURIComponent(serverKey()), encodeURIComponent(project)]) {
      dir = await dir.getDirectoryHandle(part, { create })
    }
    return dir
  } catch (e) {
    if (!create && missing(e)) return null
    throw e
  }
}

/**
 * The project's complete copies on this device, by version. Copies of sources that
 * have since changed or gone are deleted on the way.
 */
export async function keptProxies(project: string, proxies: SourceProxy[]): Promise<Map<string, File>> {
  const kept = new Map<string, File>()
  // A server from before versions cannot say which copy is current.
  if (!canKeepProxies() || proxies.some((p) => !p.version)) return kept
  const dir = await projectDir(project, false)
  if (!dir) return kept
  const byName = new Map(proxies.map((p) => [`${p.version}.mp4`, p]))
  const stale: string[] = []
  for await (const [name, handle] of dir.entries()) {
    const proxy = byName.get(name)
    if (!proxy) {
      stale.push(name)
      continue
    }
    const file = await (handle as FileSystemFileHandle).getFile()
    // A download cut short by a closed tab leaves an empty file: not a copy.
    if (proxy.state === 'ready' && file.size === proxy.bytes) kept.set(proxy.version!, file)
  }
  for (const name of stale) await dir.removeEntry(name).catch(() => {})
  return kept
}

/** Copy one ready proxy to this device. `onprogress` gets 0..1. */
export async function keepProxy(
  project: string,
  proxy: SourceProxy,
  signal: AbortSignal,
  onprogress: (done: number) => void,
): Promise<void> {
  const name = `${proxy.version}.mp4`
  // no-store: the HTTP cache would hold a second copy.
  const r = await fetch(proxyFileUrl(project, proxy.file), { signal, cache: 'no-store' })
  if (!r.ok || !r.body) throw new Error(`Could not download ${proxy.file} (HTTP ${r.status})`)
  const dir = (await projectDir(project, true))!
  const handle = await dir.getFileHandle(name, { create: true })
  let got = 0
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) {
      got += chunk.byteLength
      if (proxy.bytes) onprogress(Math.min(1, got / proxy.bytes))
      out.enqueue(chunk)
    },
  })
  try {
    // The file only takes the new contents when the stream closes cleanly.
    await r.body.pipeThrough(count).pipeTo(await handle.createWritable(), { signal })
    if (got !== proxy.bytes) throw new Error(`${proxy.file} changed while it was downloading. Try again.`)
  } catch (e) {
    await dir.removeEntry(name).catch(() => {})
    if (e instanceof DOMException && e.name === 'QuotaExceededError')
      throw new Error('Not enough free space on this device.')
    throw e
  }
}

/** Remove one project's copies from this device. */
export async function dropProxies(project: string): Promise<void> {
  const dir = await projectDir(project, false)
  if (!dir) return
  const names: string[] = []
  for await (const name of dir.keys()) names.push(name)
  for (const name of names) await dir.removeEntry(name)
}

/** Bytes every kept proxy takes on this device, for all projects and servers. */
export async function keptBytes(): Promise<number> {
  if (!canKeepProxies()) return 0
  const size = async (dir: FileSystemDirectoryHandle): Promise<number> => {
    let n = 0
    for await (const h of dir.values()) {
      n +=
        h.kind === 'file'
          ? (await (h as FileSystemFileHandle).getFile()).size
          : await size(h as FileSystemDirectoryHandle)
    }
    return n
  }
  try {
    return await size(await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT))
  } catch (e) {
    if (missing(e)) return 0
    throw e
  }
}

export async function dropAllProxies(): Promise<void> {
  try {
    await (await navigator.storage.getDirectory()).removeEntry(ROOT, { recursive: true })
  } catch (e) {
    if (!missing(e)) throw e
  }
}
