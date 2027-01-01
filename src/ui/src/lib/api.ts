import type { ClipZoom } from './clip-zoom'
import type { ColorAdjust } from './grade'

/** The aspect ratio and the content container as one key: "9:16", or "4:3-in-9:16" (see aspects.ts). */
export type ProjectAspect = string

export interface ProjectSummary {
  name: string
  status: string
  busy: boolean
  /** Set once the video has gone out; hidden from the list by default. */
  published: boolean
  /** "ai" for a ready-reel or AI-chat project, "human" for one made by hand. */
  origin?: 'ai' | 'human'
  /** First few input filenames, for the stacked thumbnails in the list. */
  videos: string[]
  videoCount: number
}

export interface Segment {
  index: number
  start: number
  end: number
  duration: number
  in_frame: number
  out_frame: number
  text: string
  preview: string
}

/** A source's own crop: fractions (0..1) of its frame. See src/server/lib/source-crop.js. */
export interface SourceCrop {
  x: number
  y: number
  width: number
  height: number
}

export interface VideoFile {
  name: string
  hasSrt: boolean
  hasJson: boolean
  segments: Segment[] | null
  crop: SourceCrop | null
}

export interface RenderInfo {
  id: string
  timestamp: number
  hasOutput: boolean
  hasAudioCentered: boolean
  hasMixed: boolean
  hasLeftCentered: boolean
  hasRightCentered: boolean
  hasBothCentered: boolean
  status: 'running' | 'completed' | 'failed'
  quality?: RenderQuality
}

/** Encoder quality for a Melt render; `max` is the highest-bitrate option. */
export type RenderQuality = 'standard' | 'max'

const QUALITY_KEY = 'ave.renderQuality'

/** The quality this device last picked; every Melt render uses it, the editor's too. */
export function getRenderQuality(): RenderQuality {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'max' ? 'max' : 'standard'
  } catch {
    return 'standard'
  }
}

export function setRenderQuality(quality: RenderQuality): void {
  try {
    localStorage.setItem(QUALITY_KEY, quality)
  } catch {
    /* not remembered in a private window; this render still uses it */
  }
}

export interface ProjectStatus {
  name: string
  status: string
  busy: boolean
  /** What is running: "project" (setup), "subtitles", "render", ... null when idle. */
  busyTask?: string | null
  /** A render still baking its sources (before melt starts), else null. */
  baking?: { kind: string | null; source: string | null; startedAt: number | null; bytes: number | null } | null
  origin?: 'ai' | 'human'
  log: string
  videos: VideoFile[]
  removedVideos: string[]
  renders: RenderInfo[]
  published: boolean
  aspectRatio: ProjectAspect | null
  /** Music under a render with no edit, from the project dir ("public/x.m4a"); null for none. */
  backgroundMusic: string | null
  /** Every music file in public/, as "public/<file>": what backgroundMusic can be. */
  musicFiles: string[]
  /** Playable seconds of each video/audio file in public/ (video: the video stream). */
  mediaDurations?: Record<string, number | null>
  /** Width over height of each video's picture, as the filmstrip draws it. */
  mediaAspects?: Record<string, number | null>
  /**
   * Sources carrying an HLG/PQ transfer. The render converts these to BT.709
   * before anything else, so the preview has to do the same or it shows a
   * different picture than it renders.
   */
  hdrSources?: string[]
}

export interface LibrarySticky {
  name: string
  createdAt: string
  title: string | null
  videos: string[]
  videoTimestamps: Record<string, number>
}

export interface InboxClip {
  name: string
  size: number
  modifiedAt: string
  createdAt: string
  sidecarExt: string | null
}

/**
 * Single-address read used by `apiUrl`. The server registry
 * (`$lib/servers.svelte.ts`) owns the list and mirrors its primary address into
 * this key on every change, so this stays in sync without a circular import.
 */
const SERVER_KEY = 'ave.serverUrl'
/** What the registry writes there when no backend is connected. */
export const SERVER_OFF = 'off'

function getServerBase(): string {
  if (typeof window === 'undefined') return ''
  const s = localStorage.getItem(SERVER_KEY)
  if (s && s.trim()) {
    return s.trim().replace(/\/$/, '')
  }
  return ''
}

/**
 * Why an upload XHR failed. A 405 with no ave server configured means the POST
 * went to the static host the PWA is served from (GitHub Pages answers 405 to any
 * POST), not to an ave server. Say that, rather than the bare "405 Not Allowed"
 * page: it reads like a server-side refusal otherwise.
 */
function uploadError(xhr: XMLHttpRequest): Error {
  if (xhr.status === 405 && !getServerBase()) {
    return new Error('No ave server configured — add one in Settings (on the phone: http://localhost:3000).')
  }
  return new Error(xhr.responseText || `Upload failed (${xhr.status})`)
}

/** Names the connected backend, for things stored per backend. */
export function serverKey(): string {
  return getServerBase() || window.location.origin
}

export function apiUrl(path: string): string {
  const server = getServerBase()
  // Nothing connected: an address that never leaves the browser, so no request
  // (nor any <video> or <img>) reaches the page's own origin by accident.
  if (server === SERVER_OFF) return 'about:blank'
  if (server) {
    // if path already starts with /api, keep as-is relative to server
    if (path.startsWith('/api')) {
      return `${server}${path}`
    }
    if (path.startsWith('/')) {
      return `${server}/api${path}`
    }
    return `${server}/api/${path}`
  }
  // local/dev: use relative paths (Vite proxy)
  if (path.startsWith('/api')) return path
  if (path.startsWith('/')) return `/api${path}`
  return `/api/${path}`
}

const base = '/api/projects'

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  if (getServerBase() === SERVER_OFF) throw new Error('No server connected. Pick one in Settings.')
  const r = await fetch(apiUrl(url), init)
  // An empty body means the request died before the server answered (it
  // restarted, or the connection dropped). Say that, instead of letting
  // JSON.parse throw "Unexpected end of JSON input".
  const text = await r.text()
  let data: { error?: string } | null = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error(`The server sent a response that was not JSON (HTTP ${r.status}).`)
    }
  }
  if (!r.ok) throw new Error(data?.error || `Request failed (HTTP ${r.status})`)
  if (data === null) throw new Error(`The server closed the request without an answer (HTTP ${r.status}).`)
  return data as T
}

export async function getProjects(): Promise<ProjectSummary[]> {
  return json(base)
}

export interface TemplateEntry {
  name: string
  label: string
  /** The project ratio the template starts with. */
  aspect: string
}

/** The families in fonts/, which no device has installed. */
export async function getLocalFonts(): Promise<string[]> {
  return json('/api/fonts/local')
}

export interface FontFaceEntry {
  weight: string
  style: string
}

/** The font files of a family that a browser can load. */
export async function getFontFaces(family: string): Promise<FontFaceEntry[]> {
  const data = await json<{ faces: FontFaceEntry[] }>(`/api/fonts/${encodeURIComponent(family)}/faces`)
  return data.faces
}

export function fontFaceUrl(family: string, index: number): string {
  return apiUrl(`/api/fonts/${encodeURIComponent(family)}/faces/${index}`)
}

/** Font families the renderer can use, from its fontconfig. */
export async function getFonts(): Promise<string[]> {
  return json('/api/fonts')
}

export async function getTemplates(): Promise<TemplateEntry[]> {
  return json(`${base}/templates`)
}

export async function createProject(
  name: string,
  template: string,
  defaultFont?: string | null,
): Promise<{ name: string }> {
  return json(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, template, defaultFont: defaultFont ?? undefined }),
  })
}

export async function addInputsFromSticky(projectName: string, stickyName: string): Promise<{ filenames: string[] }> {
  return json(`${base}/${encodeURIComponent(projectName)}/inputs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: { sticky: stickyName } }),
  })
}

export async function addInputFromInbox(projectName: string, inboxFilename: string): Promise<{ filename: string }> {
  return json(`${base}/${encodeURIComponent(projectName)}/inputs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: inboxFilename }),
  })
}

/**
 * Move an ingested source into a project and turn its kept moments into clips.
 * `segments` is 'all' or the indexes to keep. The master leaves the ingestion
 * library — projects are the long-term storage — and is never re-cut.
 */
export async function addInputFromIngestSource(
  projectName: string,
  sourceId: string,
  segments: 'all' | number[] = 'all',
): Promise<IngestImportResult> {
  return json(`${base}/${encodeURIComponent(projectName)}/inputs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: { library: sourceId, segments } }),
  })
}

export interface IngestImportResult {
  filename: string
  input: string
  sourceId: string
  clipsAdded: number
  segmentsAvailable: number
  keptDuration: number
  srt: boolean
  ingestion: string
  artifacts: string[]
}

/** Rename a project's folder. `newName` is the whole name (date, account, title). */
export function renameProject(name: string, newName: string): Promise<{ name: string }> {
  return json(`${base}/${name}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName }),
  })
}

export async function getStatus(name: string): Promise<ProjectStatus> {
  return json(`${base}/${name}/status`)
}

export function uploadFile(
  name: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ filename: string }> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('video', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(`${base}/${name}/inputs`))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText))
      } else {
        reject(uploadError(xhr))
      }
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(form)
  })
}

export async function uploadMultipleFiles(
  name: string,
  files: File[],
  onFileProgress?: (fileIndex: number, filePct: number) => void,
  onFileComplete?: (fileIndex: number, success: boolean) => void,
): Promise<{ filenames: string[]; failed: string[] }> {
  const filenames: string[] = []
  const failed: string[] = []

  for (let i = 0; i < files.length; i++) {
    try {
      const data = await uploadFile(name, files[i], (pct) => {
        onFileProgress?.(i, pct)
      })
      filenames.push(data.filename)
      onFileComplete?.(i, true)
    } catch {
      failed.push(files[i].name)
      onFileComplete?.(i, false)
    }
  }

  return { filenames, failed }
}

export async function subtitles(
  name: string,
  file: string,
  language?: string,
  /** Source seconds to transcribe again; the rest of the transcript is kept. */
  ranges?: { start: number; end: number }[],
): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/subtitles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file, language: language || undefined, ranges }),
  })
}

/** Hear a part of a source again (source seconds, 2 minutes at most). The transcript is not changed. */
export function subtitlePart(
  name: string,
  file: string,
  start: number,
  end: number,
): Promise<{ words: { start: number; end: number; text: string }[] }> {
  return json(`${base}/${encodeURIComponent(name)}/subtitles/part`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file, start, end }),
  })
}

export function subtitleVttUrl(project: string, video: string): string {
  return apiUrl(`${base}/${project}/subtitle-vtt/${encodeURIComponent(video)}`)
}

/** How two recordings line up: time in `to` = time in `from` + offset. Throws with the reason when it cannot be found. */
export function getSourceOffset(
  name: string,
  from: string,
  to: string,
): Promise<{ offset: number; method: 'audio' | 'timestamps'; how: string[] }> {
  return json(
    `${base}/${encodeURIComponent(name)}/source-offsets?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
  )
}

export async function setBackgroundMusic(name: string, file: string | null): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/background-music`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  })
}

export async function setPublished(name: string, published: boolean): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/published`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ published }),
  })
}

export async function setAspectRatio(name: string, aspect: ProjectAspect): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/aspect`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aspect }),
  })
}

export async function getSrt(project: string, video: string): Promise<{ content: string }> {
  return json(`${base}/${project}/srt/${encodeURIComponent(video)}`)
}

export async function saveSrt(project: string, video: string, content: string): Promise<{ ok: boolean }> {
  return json(`${base}/${project}/srt/${encodeURIComponent(video)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  })
}

export async function reorderVideos(name: string, order: string[]): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/reorder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order }),
  })
}

export async function removeInput(name: string, file: string): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/remove-input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  })
}

export async function audioCenter(name: string, renderId: string): Promise<{ started: boolean }> {
  return json(`${base}/${name}/audio-center`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ renderId }),
  })
}

export async function channelCenter(
  name: string,
  renderId: string,
  channel: 'left' | 'right' | 'both',
): Promise<{ started: boolean }> {
  return json(`${base}/${name}/channel-center`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ renderId, channel }),
  })
}

/**
 * Weighted mix of the two channels of a finished render. `left` / `right` are gains
 * on the source channels, both landing in both ears - the same route the fixed
 * presets use, so the server keeps one implementation.
 */
export async function channelMix(
  name: string,
  renderId: string,
  mix: { left: number; right: number },
): Promise<{ started: boolean }> {
  return json(`${base}/${name}/channel-center`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ renderId, ...mix }),
  })
}

export async function restoreInput(name: string, file: string): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/restore-input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  })
}

export async function renameInput(
  name: string,
  file: string,
  newName: string,
): Promise<{ ok: boolean; oldName: string; newName: string }> {
  return json(`${base}/${name}/rename-input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file, newName }),
  })
}

export async function stop(name: string): Promise<void> {
  await fetch(apiUrl(`${base}/${name}/stop`), { method: 'POST' })
}

export interface SubtitleStyle {
  fontFamily: string | null
  fontSize: number | null
  color: string | null
  outlineColor: string | null
  halign: string | null
}

export interface ProjectConfig {
  composition?: { width: number; height: number; fps: number }
  videos?: { src: string; srtPath?: string; videoFit?: string }[]
  inputOrder?: string[]
  subtitleStyle?: SubtitleStyle
}

export async function getConfig(name: string): Promise<ProjectConfig> {
  return json(`${base}/${name}/config`)
}

export async function getRenderLog(name: string, renderId: string): Promise<{ log: string }> {
  return json(`${base}/${name}/renders/${renderId}/log`)
}

export function renderOutputUrl(name: string, renderId: string): string {
  return apiUrl(`${base}/${name}/renders/${renderId}/output`)
}

/** A render's thumbnail: its first frame, the title card. `download` saves it as a file. */
export function renderThumbnailUrl(name: string, renderId: string, download = false): string {
  return apiUrl(`${base}/${name}/renders/${renderId}/thumbnail${download ? '?download=1' : ''}`)
}

export function renderAudioCenteredUrl(name: string, renderId: string): string {
  return apiUrl(`${base}/${name}/renders/${renderId}/audio-centered`)
}

export function renderChannelCenteredUrl(name: string, renderId: string, channel: 'left' | 'right' | 'both'): string {
  return apiUrl(`${base}/${name}/renders/${renderId}/${channel}-centered`)
}

export function renderMixedUrl(name: string, renderId: string): string {
  return apiUrl(`${base}/${name}/renders/${renderId}/mixed`)
}

export function publicFileUrl(project: string, filename: string): string {
  return apiUrl(`${base}/${project}/public/${encodeURIComponent(filename)}`)
}

/** A source's small stand-in for the editor preview. The render never uses it. */
export interface SourceProxy {
  file: string
  state: 'none' | 'queued' | 'running' | 'ready' | 'failed'
  /** Changes when the source does. Missing from an older server. */
  version?: string
  /** 0..1 while running. */
  progress?: number
  bytes?: number
  /** The source's own displayed size, once ready. */
  width?: number
  height?: number
  error?: string
}

const proxiesOf = (r: { proxies: SourceProxy[] }) => r.proxies

export async function getProxies(project: string): Promise<SourceProxy[]> {
  return proxiesOf(await json(`${base}/${encodeURIComponent(project)}/proxies`))
}

/** Make a proxy for every source without one. */
export async function startProxies(project: string): Promise<SourceProxy[]> {
  return proxiesOf(await json(`${base}/${encodeURIComponent(project)}/proxies`, { method: 'POST' }))
}

export async function stopProxies(project: string): Promise<SourceProxy[]> {
  return proxiesOf(await json(`${base}/${encodeURIComponent(project)}/proxies/queue`, { method: 'DELETE' }))
}

export function proxyFileUrl(project: string, filename: string): string {
  return apiUrl(`${base}/${encodeURIComponent(project)}/proxies/${encodeURIComponent(filename)}`)
}

/** How many thumbnails a source's filmstrip holds: about one every 2 s, between 6 and 48. */
export function filmstripFrames(duration: number): number {
  return Math.max(6, Math.min(48, Math.ceil(duration / 2)))
}

/** `frames` thumbnails at the picture's own shape, `step` seconds apart from `start`, side by side in one image (72 tall). `crop` (fractions of the picture) keeps just that part. */
export function publicFileFilmChunkUrl(
  project: string,
  filename: string,
  start: number,
  step: number,
  frames: number,
  crop?: SourceCrop | null,
): string {
  const c = crop
    ? `&crop=${[crop.x, crop.y, crop.width, crop.height].map((v) => Math.round(v * 1000) / 1000).join(',')}`
    : ''
  return apiUrl(
    `${base}/${project}/public/${encodeURIComponent(filename)}/filmchunk?start=${start}&step=${step}&frames=${frames}${c}`,
  )
}

/** The source's thumbnails side by side in one image (128x72 each), for a timeline clip. */
export function publicFileFilmstripUrl(project: string, filename: string, frames: number): string {
  return apiUrl(`${base}/${project}/public/${encodeURIComponent(filename)}/filmstrip?frames=${frames}`)
}

export function publicFilePosterUrl(project: string, filename: string): string {
  return apiUrl(`${base}/${project}/public/${encodeURIComponent(filename)}/poster`)
}

/**
 * Click handler for a download link. Same-origin, the link's `download` attribute
 * does the job. Cross-origin (the PWA on Pages talking to a server elsewhere)
 * browsers ignore `download` and navigate instead, which in the installed app goes
 * nowhere, so fetch the bytes and save them from a same-origin blob: URL.
 */
export async function saveDownload(event: MouseEvent, url: string, filename: string): Promise<void> {
  if (new URL(url, location.href).origin === location.origin) return
  event.preventDefault()
  try {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const href = URL.createObjectURL(await r.blob())
    Object.assign(document.createElement('a'), { href, download: filename }).click()
    setTimeout(() => URL.revokeObjectURL(href), 60_000)
  } catch {
    // Let the browser have a go in its own tab; the server sends it as an attachment.
    window.open(url, '_blank')
  }
}

// --- Editor ---

/**
 * A per-clip filter. Applied to just that clip's frames in the render, so one
 * cut can be graded or reframed without touching its neighbours.
 *
 * `lut` and `color` are the clip's grade; `crop` changes its framing. Options are per
 * type — see the discriminated members below.
 */
export type ClipFilter =
  | {
      id?: string
      type: 'lut'
      lut: string
      /** How much of the LUT is mixed in, 0..100. Omitted = 100. */
      strength?: number
    }
  /** The colour sliders, each -100..100; only the moved ones are stored. See $lib/grade. */
  | ({ id?: string; type: 'color' } & ColorAdjust)
  /** Blurs the layer's picture. Px at 1080 lines. */
  /** On a tracked object, `area` widens what is blurred past its outline, percent of its box. */
  | { id?: string; type: 'blur'; strength: number; area?: number }
  /** A line around the edges of the layer's picture. `color` is rrggbb. */
  | { id?: string; type: 'outline'; width: number; color: string }
  | {
      id?: string
      type: 'crop'
      aspectRatio: string
      /**
       * A free crop: the box to keep, as fractions of the picture after the
       * source's own crop. When present it replaces the ratio, stretch and
       * offsets; `aspectRatio` then only names the nearest preset.
       */
      rect?: SourceCrop
      /**
       * false (default): centre-crop to the ratio, cutting off the overhang.
       * true: squeeze the whole frame into the ratio, distorting it.
       */
      stretch?: boolean
      /**
       * Where the crop box sits in the picture, -1..1 of the slack the crop
       * leaves on that axis: 0 (default) centred, -1 flush left/top, +1 flush
       * right/bottom. A stretch keeps every pixel, so it ignores these.
       */
      offsetX?: number
      offsetY?: number
    }
  | { id?: string; type: 'transition'; kind: string; duration?: number }
  | { id?: string; type: 'animation'; kind: string; start?: number; end?: number }
  | {
      id?: string
      type: 'overlay'
      source: string
      position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
      size?: number
      shape?: 'rect' | 'circle'
    }

export interface ClipLayout {
  /** Left position as a percentage of the output frame width (0-100). */
  x: number
  /** Top position as a percentage of the output frame height (0-100). */
  y: number
  /** Width as a percentage of the output frame width (0-100). */
  width: number
  /** Height as a percentage of the output frame height (0-100). */
  height: number
}

/** A subtitle line changed in this edit, on top of any shift. */
export interface SubtitleLineEdit {
  /** Seconds the line's start edge moves on the timeline (a trim). */
  start?: number
  /** Seconds the line's end edge moves on the timeline (a trim). */
  end?: number
  /** The words shown in place of the transcript's. */
  text?: string
  removed?: boolean
}

export interface EditorClip {
  id: string
  source: string
  inTime: number
  outTime: number
  /** A one-frame still (a freeze). It has no length of its own: any in/out, any duration, the same frame. */
  still?: boolean
  /** How fast the clip plays, 0.25 to 4. Omitted = 1. Its timeline length is (outTime - inTime) / speed. */
  speed?: number
  muted?: boolean
  hideSubtitles?: boolean
  /** Video track/layer index. 0 is the main track; >0 are independent overlay tracks. */
  track?: number
  /**
   * Track 0 only: seconds of empty timeline before this clip, left where a
   * deleted clip used to be so the clips after it keep their place. Omitted = 0.
   */
  gapBefore?: number
  /**
   * Subtitle lines moved on their own in this edit: seconds each one is shifted
   * on the timeline, keyed by the line's start in the source transcript in
   * whole ms. The transcript file is not changed. Omitted = none moved.
   */
  subtitleShifts?: Record<string, number>
  /**
   * Subtitle lines trimmed, reworded or removed in this edit, keyed like
   * subtitleShifts (an added line by its id). Omitted = none changed.
   */
  subtitleEdits?: Record<string, SubtitleLineEdit>
  /**
   * Lines of this edit's own: the second half of a split line. Source seconds,
   * like the transcript's. Moved and edited through their id, as above.
   */
  subtitleAdded?: { id: string; start: number; end: number; text: string; layer?: number }[]
  /**
   * Parts heard again, in source seconds. Their words are in subtitleAdded with
   * `layer: 1` (the S2 row) and replace the S1 lines there. Omitted = none.
   */
  subtitleRetries?: { start: number; end: number }[]
  /**
   * Where this clip sits on the assembled timeline when track > 0.
   * Track 0 clips are laid out sequentially; track > 0 clips use these values
   * so they can overlap the main timeline.
   */
  assembledInTime?: number
  assembledOutTime?: number
  /**
   * Position and size of the clip on the output frame, on any track. Omitted
   * on a track 0 clip = it fills the frame. Percentages are relative to the
   * output frame width/height.
   */
  layout?: ClipLayout
  /**
   * Rotation of the clip's picture in degrees, clockwise about the centre of
   * its layout box. Omitted = 0. The render turns it with qtblend, so the
   * corners may reach outside the band.
   */
  rotate?: number
  /**
   * How far the picture is zoomed in inside its box, and which part shows. The
   * box does not change. Omitted = not zoomed. See clip-zoom.ts.
   */
  zoom?: ClipZoom
  /** Per-clip filters, in the order they apply. Omitted = none. */
  filters?: ClipFilter[]
  /** A layer that shows one tracked object alone, see-through everywhere else. */
  cutout?: { id: string }
  /** Where a layer made by tracking came from: the clip it was tracked on, and the track's id. */
  origin?: { kind: 'tracking'; clip: string; tracking: string }
  /** What has been tracked in this clip's footage, kept for later use. Ids for `getCutout`. */
  tracking?: string[]
}

/** Rings of [x, y] in fractions of the picture; a ring inside another is a hole. */
export type Outline = [number, number][][]

/** What was selected on one frame of the footage, at second `t` of it, with the box around it. */
export interface TrackSeed {
  t: number
  x: number
  y: number
  w: number
  h: number
  outline: Outline
}

/** One tap or circled area on a frame, added to `outline` or taken away from it. */
export type SelectStep = { source: string; t: number; add: boolean; outline: Outline } & (
  | { point: [number, number] }
  | { loop: [number, number][] }
)

export interface TrackRequest {
  source: string
  start: number
  end: number
  seeds: TrackSeed[]
}

/** What the tracker followed through a stretch of `source`: what a cutout layer shows. */
export interface Cutout {
  source: string
  seeds: TrackSeed[]
  track: Track
}

/** What the tracker followed: one [x, y, w, h, found] box per frame, `fps` a second from `start`. */
export interface Track {
  start: number
  fps: number
  boxes: number[][]
}

export interface TrackJob {
  id: string
  state: 'queued' | 'running' | 'done' | 'failed'
  progress: number
  /** The saved cutout's id, once done. */
  cutout?: string
  /** The outlines it was cut with, once done: the selections, and after a finer pass more from its frames. */
  seeds?: TrackSeed[]
  /** Stretches the tracker knows it lost, in source seconds. */
  lost?: [number, number][]
  /** The boxes followed, once done. */
  track?: Track
  error?: string
}

/**
 * A text shadow: melt has none, so the render draws the text four times behind
 * the face, stepping along (dx, dy) and fading (src/server/routes/editor.js
 * shadowFilters). Offsets are pixels at 1080 lines, like text sizes.
 */
export interface TextShadow {
  enabled: boolean
  dx: number
  dy: number
  opacity: number
  /** rrggbb, no # */
  color: string
}

/** The soft 4 px bottom-left fade, also the built-in "Soft shadow" text style (server SOFT_SHADOW). */
export const TEXT_SHADOW_DEFAULT: TextShadow = { enabled: true, dx: -4, dy: 4, opacity: 0.55, color: '000000' }

/** The box behind text. Unset means the box text has always had (black at 35%). */
export interface TextBackground {
  enabled: boolean
  /** Six hex digits, no `#`. */
  color: string
  opacity: number
}
export const TEXT_BACKGROUND_DEFAULT: TextBackground = { enabled: true, color: '000000', opacity: 0.35 }

/** The box as a CSS colour, matching the render (server text-presets normaliseBackground). */
export function backgroundCss(b: TextBackground | null | undefined): string {
  const box = b ?? TEXT_BACKGROUND_DEFAULT
  if (!box.enabled) return 'transparent'
  const hex = /^[0-9a-f]{6}$/i.test(box.color ?? '') ? box.color : '000000'
  const [r, g, bl] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r},${g},${bl},${Math.min(1, Math.max(0, box.opacity ?? 0.35))})`
}

/** The same stepped shadow as CSS, for a preview whose frame is `frameHeight` px tall at 1080 lines. */
export function shadowCss(s: TextShadow | null | undefined, frameHeight: number): string {
  if (!s?.enabled) return 'none'
  const hex = /^[0-9a-f]{6}$/i.test(s.color ?? '') ? s.color : '000000'
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const w = [1, 0.757, 0.529, 0.343]
  return w
    .map((wk, i) => {
      const k = (i + 1) / 4
      const u = (px: number) => `${((px * k) / frameHeight) * 100}cqh`
      return `${u(s.dx)} ${u(s.dy)} 0 rgba(${r},${g},${b},${(s.opacity * wk).toFixed(3)})`
    })
    .join(', ')
}

export interface TextOverlay {
  id: string
  text: string
  inTime: number
  outTime: number
  /** Text track/layer index. 0 is the first text track. */
  track?: number
  /** Where this overlay sits in the frame. Omitted = TEXT_POS_DEFAULT. */
  pos?: FramePos
  /** Drop shadow behind the text. Omitted = none. */
  shadow?: TextShadow | null
  /** Font family for this overlay. Null/omitted = the project default. */
  font?: string | null
  /** Text colour as #rrggbb. Omitted = white. */
  color?: string | null
  /** Highlight box behind the text, #rrggbb. Omitted = the default dark box; null = no box. */
  background?: string | null
  /** Opacity of that box, 0-1. Omitted = 0.35. */
  backgroundOpacity?: number
  /** Font weight, 100-1000 (700 = bold). Omitted = regular in the editor. */
  fontWeight?: number
  /** Italic face, or the font slanted when it has none. */
  italic?: boolean
  /** Outline round the text, px at 1080 lines (0 = none). Omitted/null = the render's 3px. */
  outline?: number | null
}

export interface AudioClip {
  id: string
  filename: string
  startTime: number
  duration: number
  volume?: number
}

/** A funny clip or an instant sound from the library's clips folder. */
export interface Extra {
  file: string
  kind: 'video' | 'audio'
  size: number
  /** Seconds; 0 when the file could not be read. */
  duration: number
  /** Picture size, 0 for audio. */
  width: number
  height: number
}

export function extraContentUrl(file: string): string {
  return apiUrl(`/api/library/extras/${encodeURIComponent(file)}/content`)
}

export function extraPosterUrl(file: string): string {
  return apiUrl(`/api/library/extras/${encodeURIComponent(file)}/poster`)
}

/** What copying an extra into a project answers. */
export interface AddedExtra {
  filename: string
  duration: number
  width: number
  height: number
  kind: 'video' | 'audio'
}

export async function getExtras(): Promise<{ files: Extra[]; total: number }> {
  return json('/api/library/extras')
}

/** Copy an extra into the project; the file it lands as, its length, and its kind. */
export async function addProjectExtra(projectName: string, file: string): Promise<AddedExtra> {
  return json(`${base}/${encodeURIComponent(projectName)}/extras`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file }),
  })
}

export interface LutEntry {
  id: string // e.g. "negative_color/fuji_superia_200.cube"
  name: string // human-readable, e.g. "fuji superia 200"
  category: string // e.g. "negative color"
  thumbnail: string | null // URL to thumbnail image, or null if not available
}

/**
 * A rectangle or ellipse over the picture for a stretch of the timeline. It
 * blurs what is under it, fills it with a colour, or both. Rendered above every
 * video layer and below text and subtitles.
 */
export interface ShapeOverlay {
  id: string
  /** On the assembled timeline, seconds. */
  inTime: number
  outTime: number
  shape: 'rect' | 'ellipse'
  /** Position and size, percent of the output frame. */
  layout: ClipLayout
  /** Blur strength, px at 1080 lines (0-100). 0 = no blur. */
  blur: number
  /** Fill colour '#rrggbb'; null = no fill. */
  color: string | null
  /** Fill opacity 0-1. */
  opacity: number
  /** Shape row; higher rows draw over lower ones. Omitted = 0. */
  track?: number
}

export interface EditorState {
  clips: EditorClip[]
  textOverlays: TextOverlay[]
  shapes?: ShapeOverlay[]
  audioClips?: AudioClip[]
  showSubtitles?: boolean
  videoVolume?: number
  /** LUT id from the Film-Luts library, e.g. "negative_color/fuji_superia_200.cube". Null = no LUT. */
  selectedLut?: string | null
  /** Where burnt-in subtitles sit in the output frame. */
  subtitlePos?: SubtitlePos
  /** Drop shadow behind the subtitles. Omitted = none. */
  subtitleShadow?: TextShadow | null
  /** Box behind the subtitles, from the text style. Omitted = black at 35%. */
  subtitleBackground?: TextBackground | null
  /** Outline round the subtitles, px at 1080 lines (0 = none). Omitted = 2px without a shadow, none with one. */
  subtitleOutline?: number | null
  /** Project default font for subtitles and text overlays. Null = built-in. */
  defaultFont?: string | null
  /**
   * Weight that font is drawn at, 100-1000 (700 = bold). It is the subtitles'
   * own weight and the fallback for a text overlay that sets none. Omitted =
   * whatever weight the chosen face carries.
   */
  defaultFontWeight?: number | null
  /** Subtitles slant, for a face that has no italic of its own. */
  defaultFontItalic?: boolean
  /** Names given to layers, keyed by kind and zero-based number: "video:1", "text:0", "shape:0". Omitted = none. */
  layerNames?: Record<string, string>
  /** Grades of whole video layers: `lut` and `color` filters by zero-based track. A clip's own grade wins. Omitted = none. */
  layerGrades?: Record<string, ClipFilter[]>
  /** Render only from this second of the timeline (may be before 0 when an overlay hangs there). Omitted = the earliest start. */
  renderIn?: number
  /** Render only up to this second. Omitted = the end of the timeline. */
  renderOut?: number
  /** Aspect ratio this edit exports at (a key of the server's ASPECTS). Omitted = the project's. */
  aspectRatio?: string | null
  /** Render quality for this edit's export. Omitted = standard. */
  quality?: RenderQuality
  /** Output frame the edit renders into. Server-supplied on read; not saved. */
  frame?: { width: number; height: number }
  /** Frames per second the render runs at. Server-supplied on read; not saved. */
  fps?: number
  /** User-facing name for this saved edit snapshot. Only on an edit entry, never on the timeline in ave.json. */
  name?: string
  /**
   * The genai request that produced this edit, kept in the snapshot so it
   * survives reloads. Only on an edit entry, never on the timeline in ave.json.
   */
  prompt?: string
}

/**
 * Placement of burnt-in text in the frame — subtitles or a text overlay.
 * Percentages of the frame, not pixels, so the setting survives a change of
 * output resolution or aspect ratio.
 */
export interface FramePos {
  /** Top edge of the text box, as % of frame height (0 = top). */
  top: number
  /** Horizontal inset from both edges, as % of frame width. */
  margin: number
  /** Font size in output pixels. */
  size: number
  halign: 'left' | 'centre' | 'right'
}

/** @deprecated Use FramePos — kept so existing imports keep compiling. */
export type SubtitlePos = FramePos

export const SUBTITLE_POS_DEFAULT: FramePos = { top: 67, margin: 0, size: 96, halign: 'centre' }
/** Matches the overlay's previous fixed geometry (y=1300 of 3840, size 60). */
export const TEXT_POS_DEFAULT: FramePos = { top: 34, margin: 0, size: 60, halign: 'centre' }

export async function getLutLibrary(projectName: string): Promise<LutEntry[]> {
  const luts = await json<LutEntry[]>(`${base}/${projectName}/renderers/luts/library`)
  // The server names a preview by its path alone; the app may be served from somewhere else.
  return luts.map((l) => ({ ...l, thumbnail: l.thumbnail && apiUrl(l.thumbnail) }))
}

export function getLutCube(projectName: string, lutId: string): Promise<string> {
  return fetch(apiUrl(`${base}/${projectName}/renderers/mlt/luts?lut=${encodeURIComponent(lutId)}`)).then((r) => {
    if (!r.ok) throw new Error('LUT not found')
    return r.text()
  })
}

/**
 * The HDR -> BT.709 correction as one cube, for an HLG source's preview. Same
 * chain the producer applies: transfer, gamut, saturation trim.
 */
export function getHdrCube(projectName: string): Promise<string> {
  return fetch(apiUrl(`${base}/${projectName}/renderers/mlt/luts/hdr`)).then((r) => {
    if (!r.ok) throw new Error('No HDR correction LUT')
    return r.text()
  })
}

/** Start a new edit on the project's draft. `unsaved`: it holds work in no saved edit and was left alone; call again saying what to do with it. */
export function newEdit(
  name: string,
  choice: { save?: boolean; discard?: boolean } = {},
): Promise<{ unsaved: boolean; clips?: number }> {
  return json(`${base}/${encodeURIComponent(name)}/editor/new`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(choice),
  })
}

export function getEditorState(name: string): Promise<EditorState> {
  return json(`${base}/${name}/editor`)
}

export function saveEditorState(name: string, state: EditorState): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/editor`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  })
}

/**
 * Render the timeline through melt. `state` carries the in-memory timeline so an
 * unsaved edit still renders; `editId` (an `edit-<epoch>` id or its filename)
 * records which saved edit the render came from in ave.json's `renders`.
 */
export function renderEditor(
  name: string,
  state?: EditorState,
  editId?: string | null,
  // A saved edit rendered from outside the editor keeps the quality saved with it.
  quality: RenderQuality = state?.quality ?? getRenderQuality(),
): Promise<{ queued: boolean; position: number }> {
  // `queue`: the server answers at once and bakes and renders in the background,
  // one render per project at a time. Without it the request would stay open for
  // the whole source bake, minutes on a 4K file.
  return json(`${base}/${name}/editor/render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(state ?? {}), ...(editId ? { editId } : {}), quality, queue: true }),
  })
}

export function saveAveEdit(name: string, state: EditorState): Promise<{ filename: string; epoch: number }> {
  return json(`${base}/${name}/ave-edits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  })
}

export function getAveEdits(
  name: string,
): Promise<{ filename: string; epoch: number; name: string | null; prompt: string | null }[]> {
  return json(`${base}/${name}/ave-edits`)
}

export function getAveEdit(name: string, filename: string): Promise<EditorState> {
  return json(`${base}/${name}/ave-edit/${encodeURIComponent(filename)}`)
}

/** Is the local genai editor service installed, and which model/backend will it use? */
export function getGenaiStatus(
  name: string,
): Promise<{ available: boolean; online?: boolean; backend: string; baseUrl: string; model: string }> {
  return json(`${base}/${encodeURIComponent(name)}/genai`)
}

/**
 * Ask the local model for a whole edit and save it into the project's Edits.
 * Runs to completion in one request — a vision pass can take minutes, so there
 * is no client-side timeout. Resolves once the snapshot is on disk.
 */
export function createGenaiEdit(
  name: string,
  instruction: string,
  {
    vision = false,
    maxSeconds,
    library,
    apply = false,
    mode,
    signal,
  }: {
    vision?: boolean
    maxSeconds?: number
    library?: boolean
    apply?: boolean
    mode?: 'auto'
    signal?: AbortSignal
  } = {},
): Promise<{
  ok: boolean
  /** With mode "auto": what the service did. answer = nothing changed; change = new clips for the open edit (unsaved); create = a new saved edit. */
  kind?: 'answer' | 'change' | 'create'
  name?: string
  summary?: string
  duration?: number
  filename?: string
  clips?: EditorClip[]
  answered?: boolean
  answer?: string
}> {
  return json(`${base}/${encodeURIComponent(name)}/genai`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ instruction, vision, maxSeconds, library, apply, mode }),
    signal,
  })
}

export function uploadProjectAudio(
  projectName: string,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<{ filename: string; duration: number }> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('audio', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(`${base}/${encodeURIComponent(projectName)}/audio`))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText))
      reject(uploadError(xhr))
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(form)
  })
}

export function updateAveEdit(name: string, filename: string, state: EditorState): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/ave-edits/${encodeURIComponent(filename)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  })
}

export function renameAveEdit(name: string, filename: string, newName: string): Promise<{ name: string }> {
  return json(`${base}/${name}/ave-edits/${encodeURIComponent(filename)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName }),
  })
}

export function deleteAveEdit(name: string, filename: string): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/ave-edits/${encodeURIComponent(filename)}`, { method: 'DELETE' })
}

export function deleteRender(name: string, id: string): Promise<{ ok: boolean }> {
  return json(`${base}/${name}/renders/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function setSourceCrop(name: string, file: string, crop: SourceCrop): Promise<{ crop: SourceCrop | null }> {
  return json(`${base}/${name}/sources/${encodeURIComponent(file)}/crop`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(crop),
  })
}

export function clearSourceCrop(name: string, file: string): Promise<{ crop: null }> {
  return json(`${base}/${name}/sources/${encodeURIComponent(file)}/crop`, { method: 'DELETE' })
}

// --- Library ---

const libraryBase = '/api/library'

export async function getInboxClips(offset = 0, limit = 50): Promise<{ files: InboxClip[]; total: number }> {
  return json(`${libraryBase}/inbox?offset=${offset}&limit=${limit}`)
}

export function inboxVideoUrl(filename: string): string {
  return apiUrl(`${libraryBase}/inbox/${encodeURIComponent(filename)}`)
}

export async function createEmptySticky(): Promise<LibrarySticky> {
  return json(`${libraryBase}/new-sticky`, { method: 'POST' })
}

export async function createStickyFromInbox(files: string[]): Promise<LibrarySticky> {
  return json(`${libraryBase}/inbox-to-sticky`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  })
}

export async function addToStickyFromInbox(stickyName: string, files: string[]): Promise<{ added: string[] }> {
  return json(`${libraryBase}/${encodeURIComponent(stickyName)}/add-from-inbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  })
}

export async function getSticky(stickyName: string): Promise<LibrarySticky> {
  return json(`${libraryBase}/${encodeURIComponent(stickyName)}`)
}

export async function getLibraryStickies(limit?: number): Promise<LibrarySticky[]> {
  const q = limit ? `?limit=${limit}` : ''
  return json(`${libraryBase}${q}`)
}

export function uploadToLibrary(files: File[], onProgress?: (pct: number) => void): Promise<LibrarySticky> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    for (const f of files) form.append('videos', f)
    form.append('timestamps', JSON.stringify(files.map((f) => f.lastModified)))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(libraryBase))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText))
      } else {
        reject(uploadError(xhr))
      }
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(form)
  })
}

// --- Ingest (the distributed pipeline's drop dir and library) ---

const ingestBase = '/api/ingest'

export interface IngestConfig {
  mediaRoot: string
  /** Where the operator pastes footage; staged into inputDir before ingest. */
  ingestionDir: string
  inputDir: string
  stagingIsInput: boolean
  libraryDir: string
  available: boolean
}

/** A DJI source is two files; a master without its .LRF sidecar ingests too, slower. */
export interface InboxPair {
  id: string
  master: string
  masterSize: number
  sidecar: string | null
  sidecarSize: number
  /** Length in seconds; null while it is still being copied. */
  duration: number | null
  /** Still landing on disk — grew since the last look, or written to seconds ago. */
  copying: boolean
  grewBy: number
  ready: boolean
  /** 'pasted' — still in the ingestion dir; 'staged' — already moved to input/. */
  location: 'pasted' | 'staged'
  modifiedAt: string
  alreadyIngested: boolean
}

export interface SpeechChannel {
  /** One confidently-recognised word is enough to call the channel. */
  hasSpeech: boolean
  words: number
  confidentWords: number
  topConfidence: number
  topWord: string
  /** How many sampled windows were transcribed before deciding. */
  windows: number
  text: string
}

export interface SpeechVerdict {
  /** 'identical' = stereo container, one signal duplicated; nothing to choose between. */
  verdict: 'left' | 'right' | 'both' | 'neither' | 'mono' | 'identical'
  differenceDb?: string | null
  left: SpeechChannel | null
  right: SpeechChannel | null
}

export interface IngestSource {
  id: string
  /** The original file name, kept beside the uuid id. Null before migration. */
  name: string | null
  ingested: boolean
  hasLargeTranscript: boolean
  artifacts: Record<string, boolean>
  duration: number | null
  keptDuration: number | null
  segments: number
  speech: SpeechVerdict | null
  /** What ingest decided this clip is, and so how much of it was transcribed. */
  clipType: ClipType | null
  transcriptScope: 'full' | 'speech-only' | 'none' | null
  /** True once highlights.json (the moment index) exists. */
  indexed: boolean
  ingestedAt: string | null
}

export interface ClipType {
  type: 'talking' | 'ride' | 'mixed'
  transcribe: 'full' | 'speech-only' | 'none'
  reasons: string[]
  signals: Record<string, number | boolean | string | null>
  decidedAt: string | null
}

/** One "Make reels" run for a clip: index, project, plan, render. */
export type ReelLengthMode = 'short' | 'medium' | 'precise'

export interface ReelJob {
  id: string
  clip: string
  /** null until the account step has picked one. */
  account: string | null
  /** Set when no account was given or fixed by rule: GenAI picks from these. */
  pickFrom?: string[] | null
  /** What the account step decided, and why. */
  accountPick?: {
    account: string | null
    reason: string
    picker: 'model' | 'fallback'
    vision?: string | null
    from: string[]
  } | null
  count: number
  /** "rerender": the finished reels again in a new look, same cuts. */
  mode?: 'rerender'
  /** false: a render of the reels as saved, without applying the text style first. */
  restyle?: boolean
  /** The run a re-render took its reels from. */
  from?: string
  /** The reels a re-render restyles and renders; the others are carried as they are. */
  targets?: string[]
  /** The length asked for; `seconds` is its target. */
  length?: ReelLengthMode
  minSeconds?: number
  maxSeconds?: number
  seconds: number
  quality: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'skipped'
  trigger?: 'auto' | 'manual' | 'user'
  /** Why it is waiting: paused, or the owner's own work is running. */
  deferred?: { reason: string; since: string } | null
  /** Place in the queue while queued. */
  position?: number | null
  /** Skipped: why. */
  reason?: string
  /** Whether the account had a description to pick by. */
  described?: boolean
  step: string | null
  steps: { step: string; ms: number; note?: string | null; error?: string }[]
  project: string | null
  planner?: 'model' | 'fallback'
  plannerReason?: string | null
  vision?: string | null
  edits: {
    id: string
    name: string
    seconds: number
    clips: number
    captions: boolean
    renderId?: string
    renderStatus?: string
    output?: { width: number; height: number; duration: number } | null
    moments?: string[]
    /** The cuts in the clip's own time, [in, out] seconds. */
    ranges?: [number, number][]
  }[]
  error: string | null
  startedAt: string | null
  queuedAt?: string
  finishedAt: string | null
  ms?: number
}

/** The finished reels again with a new text style (and quality): same cuts, no re-planning. */
export async function rerenderReels(
  clip: string,
  body: { style?: ReelStyle; quality?: string; edits?: string[]; restyle?: boolean },
): Promise<ReelJob> {
  return json(`/api/library/clips/${encodeURIComponent(clip)}/reels/rerender`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function getReelJobs(clip: string): Promise<{ jobs: ReelJob[] }> {
  return json(`/api/library/clips/${encodeURIComponent(clip)}/reels`)
}

export async function startReels(
  clip: string,
  body: {
    account?: string
    count?: number
    length?: ReelLengthMode
    seconds?: number
    quality?: string
    style?: ReelStyle
    moments?: string[]
  },
): Promise<ReelJob> {
  return json(`/api/library/clips/${encodeURIComponent(clip)}/reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export interface StageRun {
  id: string
  stage: string
  arg: string
  state: 'running' | 'succeeded' | 'failed'
  exitCode: number | null
  log: string[]
  startedAt: number
  endedAt: number | null
  durationMs: number
}

export interface Peaks {
  schema: number
  sample_rate: number
  buckets_per_second: number
  duration: number
  channels: number
  peaks: { left: number[]; right?: number[] }
}

export async function getIngestConfig(): Promise<IngestConfig> {
  return json(`${ingestBase}`)
}

export async function getInbox(): Promise<{ pairs: InboxPair[] }> {
  return json(`${ingestBase}/inbox`)
}

/** A source whose ingest failed: the pair, moved aside, and why it failed. */
export interface QuarantineItem {
  /** The file stem, as it sat in the drop dir. One dir per failed source. */
  id: string
  /** The original file names, as recorded when the ingest gave up. */
  originalName: string | null
  sidecarName: string | null
  master: string | null
  masterSize: number
  sidecar: string | null
  sidecarSize: number
  files: string[]
  totalSize: number
  /** The stage's own words, from the run that failed. */
  reason: string | null
  exitCode: number | null
  failedAt: string
  modifiedAt: string
}

export async function getQuarantine(): Promise<{ items: QuarantineItem[] }> {
  return json(`${ingestBase}/quarantine`)
}

/** Move a failed source back into input/ and ingest it again. */
export async function retryQuarantine(id: string): Promise<{ started: boolean; run: StageRun }> {
  return json(`${ingestBase}/quarantine/${encodeURIComponent(id)}/retry`, { method: 'POST' })
}

export async function getIngestSources(): Promise<{ sources: IngestSource[] }> {
  return json(`${ingestBase}/sources`)
}

export async function getIngestSource(id: string): Promise<IngestSource> {
  return json(`${ingestBase}/sources/${encodeURIComponent(id)}`)
}

export async function getPeaks(id: string): Promise<Peaks> {
  return json(`${ingestBase}/sources/${encodeURIComponent(id)}/peaks.json`)
}

export interface SourceSegment {
  index: number
  start: number
  end: number
  duration: number
  /** What is said inside the moment, so the list reads without playing it. */
  text: string
}

export interface SourceSegments {
  sourceId: string
  sourceDuration: number | null
  keptDuration: number | null
  mergeGap: number | null
  bufferPre: number | null
  bufferPost: number | null
  hasMaster: boolean
  proxy: string | null
  total: number
  segments: SourceSegment[]
}

export async function getSourceSegments(id: string): Promise<SourceSegments> {
  return json(`${ingestBase}/sources/${encodeURIComponent(id)}/segments`)
}

/** One indexed moment of a clip (highlights.json): a whole spoken thought or an action peak. */
export interface Moment {
  id: string
  kind: 'speech' | 'action'
  start: number
  end: number
  duration: number
  score: number
  /** What was said; speech moments only. */
  text?: string
  /** Action moments: how loud (0-1) and how much the picture moves. */
  loudness?: number
  motion?: number
}

export async function getSourceMoments(id: string): Promise<Moment[]> {
  const h = await json<{ candidates?: Moment[] }>(`${ingestBase}/sources/${encodeURIComponent(id)}/highlights.json`)
  return h.candidates ?? []
}

/** A small still of the proxy at `t` seconds: what a moment looks like. */
export function sourceFrameUrl(id: string, t: number): string {
  return apiUrl(`${ingestBase}/sources/${encodeURIComponent(id)}/frames/${(Math.round(t * 10) / 10).toFixed(1)}.jpg`)
}

export function sourceProxyUrl(id: string): string {
  return apiUrl(`${ingestBase}/sources/${encodeURIComponent(id)}/proxy.mp4`)
}

/** The trimmed master ingest cut, still reachable by the source id after promotion. */
export function sourceMasterUrl(id: string): string {
  return apiUrl(`${ingestBase}/sources/${encodeURIComponent(id)}/master.mp4`)
}

/** `force` re-runs a stage that has already produced its output. */
export async function startStage(
  stage: string,
  arg: string,
  force = false,
): Promise<{ started: boolean; run: StageRun }> {
  return json(`${ingestBase}/runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stage, arg, force }),
  })
}

export async function getRun(id: string): Promise<StageRun> {
  return json(`${ingestBase}/runs/${encodeURIComponent(id)}`)
}

export async function getRuns(): Promise<{ runs: StageRun[] }> {
  return json(`${ingestBase}/runs`)
}

// --- Clips (upload-first pool) ---

const clipsBase = '/api/library/clips'

export interface Clip {
  /**
   * The clip's uuid. This is its identity — every URL and job keys off it — and
   * it is what makes two clips from two cards able to share a file name.
   */
  name: string
  /** The file name the clip arrived as. What the tile shows. */
  originalName: string | null
  /** The name to save or share it as: originalName with the media's real extension. */
  saveName: string | null
  size: number
  /** Length in seconds; null when the file could not be read. */
  duration: number | null
  createdAt: string
  modifiedAt: string
  sidecarExt: string | null
  /** True when this clip is the output of a quick action rather than footage. */
  edited: boolean
  /** Audio-only (an `extract-audio` output), so grids show no poster for it. */
  audio: boolean
  /** True when this clip came through the ingest stage and has moments to review. */
  ingested: boolean
  /** Still in the ingestion drop: `name` is the file stem, and it can only be watched or ingested. */
  dropped?: boolean
  /** A dropped file that is still being copied in. */
  copying?: boolean
  /** The actions that produced it, oldest first. Empty for footage off a card. */
  chain: string[]
  /** The clip this one was derived from, if any. */
  derivedFrom: string | null
  busy: boolean
  /**
   * Degrees the picture is turned by (0, 90, 180, 270, counter-clockwise), from
   * the display matrix the file carries. 0 for audio.
   */
  rotation: number
  /** True when a `proxy.mp4` sits beside the media and is turned with it. */
  hasProxy: boolean
  /**
   * Transcript state. 'silent' means whisper ran and heard nothing — distinct
   * from 'none', which means it has not run, because a silent clip is not worth
   * retrying.
   */
  subtitles: 'ready' | 'silent' | 'queued' | 'running' | 'none'
}

/** Library-wide switches, served from /api/settings. */
export interface LibrarySettings {
  autoSubtitleClips: boolean
  subtitleLanguage: string | null
  /** Make ready reels after ingest. */
  autoReels: boolean
  /** Per-account override; absent = on when the account has a description. */
  autoReelsAccounts: Record<string, boolean>
  /** The background reel queue waits while this is on (survives restarts). */
  reelsPaused: boolean
  /** Pins the account new footage's reels are for; null = GenAI picks from the footage. */
  reelsAccount: string | null
  reelCount: number
  /** Short / medium are ranges; precise is exactly reelSeconds. */
  reelLength: ReelLengthMode
  reelSeconds: number
}

export function getLibrarySettings(): Promise<LibrarySettings> {
  return json('/api/settings')
}

export interface ReelQueue {
  paused: boolean
  active: ReelJob | null
  queued: ReelJob[]
}

export function getReelQueue(): Promise<ReelQueue> {
  return json('/api/reel-queue')
}

export function cancelReels(clip: string, id: string): Promise<ReelJob> {
  return json(`/api/library/clips/${encodeURIComponent(clip)}/reels/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function skipReels(clip: string): Promise<ReelJob> {
  return json(`/api/library/clips/${encodeURIComponent(clip)}/reel-skips`, { method: 'POST' })
}

export function saveLibrarySettings(
  patch: Partial<Omit<LibrarySettings, 'autoReelsAccounts'>> & { autoReelsAccounts?: Record<string, boolean | null> },
): Promise<LibrarySettings> {
  return json('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
}

/** URL of a clip's sidecar SRT, as plain text. */
export function clipSubtitlesUrl(name: string): string {
  return apiUrl(`${clipsBase}/${encodeURIComponent(name)}/subtitles`)
}

/** Same transcript as WebVTT, which is the only caption format a <track> loads. */
export function clipSubtitlesVttUrl(name: string): string {
  return apiUrl(`${clipsBase}/${encodeURIComponent(name)}/subtitles.vtt`)
}

/** Transcribe one clip to a sidecar SRT. */
export function generateClipSubtitles(
  clip: string,
  force = false,
  /** Also build the moment index (ingest, in place) after the captions. */
  moments = false,
): Promise<{ queued: boolean; state: string; moments?: boolean }> {
  return json(`${clipsBase}/${encodeURIComponent(clip)}/subtitles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force, moments }),
  })
}

/** Transcribe every clip in the pool that has no transcript yet. */
export function backfillClipSubtitles(): Promise<{ queued: string[]; count: number }> {
  return json(`${clipsBase}/subtitles/backfill`, { method: 'POST' })
}

// --- Device gallery (on-device server) --------------------------------------
// A second server, reached separately from every other call in this file. ave on
// the phone (Termux) is a *file source*: it lists the camera folder and streams a
// file, and that is all. The clip pool, whisper and melt stay on the machine that
// can afford them, so a gallery clip reaches a project by being read from
// `localhost` and uploaded to the active ave server — the same path an upload has
// always taken.
//
// Hence the fixed base: `apiUrl()` points at the active server (the Mac), which
// is exactly the wrong host for these routes.

const deviceBase = '/api/device'
const DEVICE_KEY = 'ave.deviceUrl'
const DEVICE_DEFAULT = 'http://localhost:3000'
/** Address of the connected on-device server, written by the server registry. */
const DEVICE_CONNECTED_KEY = 'ave.connectedDeviceUrl'

/** Where the on-device server listens. Overridable for a non-default port. */
export function deviceOrigin(): string {
  if (typeof window === 'undefined') return DEVICE_DEFAULT
  try {
    // The on-device server connected in Settings (the registry writes this key).
    const connected = localStorage.getItem(DEVICE_CONNECTED_KEY)?.trim()
    if (connected) return connected.replace(/\/$/, '')
    const stored = localStorage.getItem(DEVICE_KEY)?.trim()
    if (stored) return stored.replace(/\/$/, '')
  } catch {
    /* fall through to the default */
  }
  // When the PWA is itself served from the phone's server, that origin already
  // is the device server, port and all.
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) {
    return window.location.origin
  }
  return DEVICE_DEFAULT
}

/** Point the UI at a device server on another port. Empty clears the override. */
export function setDeviceOrigin(url: string): void {
  try {
    const t = url.trim().replace(/\/$/, '')
    if (t) localStorage.setItem(DEVICE_KEY, /^https?:\/\//i.test(t) ? t : `http://${t}`)
    else localStorage.removeItem(DEVICE_KEY)
  } catch {
    /* not remembered in a private window; this session still uses the default */
  }
}

function deviceUrl(path: string): string {
  return `${deviceOrigin()}${deviceBase}${path}`
}

export interface DeviceInfo {
  /** The gallery is readable and this client is allowed to read it. */
  onDevice: boolean
  /** The server can see a gallery at all (it is the phone's own server). */
  available: boolean
  /** This client reached the server over loopback. */
  local: boolean
  /** Gallery folder names, e.g. ['DJI']. */
  roots: string[]
}

/** A video in the device gallery. Not a clip: it has no uuid and no pool dir. */
export interface DeviceClip {
  /** Opaque handle for the file, valid only against the device server. */
  id: string
  name: string
  /** The gallery folder it sits in, e.g. 'DJI'. */
  folder: string
  size: number
  modifiedAt: string
}

/**
 * Probe the on-device server. Rejects when there is none — no server on
 * `localhost`, or one that is not on the phone — which is the UI's whole gate:
 * nothing device-shaped is shown unless this resolves with `onDevice`.
 */
export async function getDeviceInfo(): Promise<DeviceInfo> {
  const r = await fetch(deviceUrl(''), { cache: 'no-store' })
  if (!r.ok) throw new Error(`No on-device server (HTTP ${r.status})`)
  return r.json()
}

export type ClipSort = 'date-desc' | 'date-asc' | 'size-desc' | 'size-asc'

function sortQuery(sort: ClipSort) {
  const [by, order] = sort.split('-')
  return `&sort=${by}&order=${order}`
}

export async function getDeviceClips(
  offset = 0,
  limit = 50,
  q?: string,
  sort: ClipSort = 'date-desc',
): Promise<{ files: DeviceClip[]; total: number }> {
  const s = q?.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''
  const r = await fetch(deviceUrl(`/clips?offset=${offset}&limit=${limit}${s}${sortQuery(sort)}`))
  if (!r.ok) throw new Error(`Could not read the gallery (HTTP ${r.status})`)
  return r.json()
}

export function deviceClipPosterUrl(id: string): string {
  return deviceUrl(`/clips/${encodeURIComponent(id)}/poster`)
}

export function deviceClipContentUrl(id: string): string {
  return deviceUrl(`/clips/${encodeURIComponent(id)}/content`)
}

/**
 * Read one gallery file off the phone as a File, ready for `uploadClips`. The
 * bytes go through the browser rather than server-to-server on purpose: the
 * phone's server has no business knowing which ave server owns the pool, and the
 * upload it feeds is the one path that is already tested.
 */
export async function readDeviceClip(clip: DeviceClip, signal?: AbortSignal): Promise<File> {
  const r = await fetch(deviceClipContentUrl(clip.id), { signal })
  if (!r.ok) throw new Error(`Could not read ${clip.name} (HTTP ${r.status})`)
  const blob = await r.blob()
  return new File([blob], clip.name, {
    type: blob.type || 'video/mp4',
    lastModified: new Date(clip.modifiedAt).getTime(),
  })
}

/**
 * Remove a clip from the phone's gallery list. Soft: the server only hides it
 * (the file stays on the phone). Call only after the copy was verified.
 */
export async function deleteDeviceClip(id: string): Promise<void> {
  const r = await fetch(deviceUrl(`/clips/${encodeURIComponent(id)}`), { method: 'DELETE' })
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.error ?? `Could not delete from the phone (HTTP ${r.status})`)
  }
}

export type ClipAction = 'center' | 'drop-channel' | 'mix' | 'crop' | 'trim' | 'mute' | 'extract-audio' | 'subtitles'

export interface ClipEdit {
  id: string
  clip: string
  action: ClipAction
  params: Record<string, unknown>
  status: 'running' | 'completed' | 'failed'
  /** The uuid of the clip the action produced, once it has one. */
  output: string | null
  /** The file name that output inherited, for a label without a second request. */
  outputName: string | null
  error: string | null
  log: string
  startedAt: string
  finishedAt: string | null
}

export async function getClips(
  offset = 0,
  limit = 50,
  filter?: 'edited' | 'original',
  q?: string,
  sort: ClipSort = 'date-desc',
): Promise<{ files: Clip[]; total: number }> {
  const f = filter ? `&filter=${filter}` : ''
  const s = q?.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''
  return json(`${clipsBase}?offset=${offset}&limit=${limit}${f}${s}${sortQuery(sort)}`)
}

export async function getClip(name: string): Promise<Clip> {
  return json(`${clipsBase}/${encodeURIComponent(name)}`)
}

export async function deleteClip(name: string): Promise<{ ok: boolean }> {
  return json(`${clipsBase}/${encodeURIComponent(name)}`, { method: 'DELETE' })
}

/** Move a clip to library/trash. Recoverable, unlike deleteClip. */
export async function trashClip(name: string): Promise<{ ok: boolean; moved: string[] }> {
  return json(`${clipsBase}/${encodeURIComponent(name)}/trash`, { method: 'POST' })
}

export function clipContentUrl(name: string): string {
  return apiUrl(`${clipsBase}/${encodeURIComponent(name)}/content`)
}

/** Cached first frame as a JPEG — lets a grid render without fetching any video. */
export function clipPosterUrl(name: string): string {
  return apiUrl(`${clipsBase}/${encodeURIComponent(name)}/poster`)
}

export function clipDownloadUrl(name: string): string {
  return apiUrl(`${clipsBase}/${encodeURIComponent(name)}/content/download`)
}

/**
 * Turn a clip in place to an absolute angle (0, 90, 180, 270 counter-clockwise).
 * It rewrites the display matrix of the clip's media and its proxy — no
 * re-encode, so it is quick and costs no quality — and returns the angle the
 * clip now carries. Unlike a quick action it makes no new clip.
 */
export async function setClipRotation(clip: string, degrees: number): Promise<{ rotation: number }> {
  return json(`${clipsBase}/${encodeURIComponent(clip)}/rotation`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ degrees }),
  })
}

export async function getClipEdits(clip: string): Promise<ClipEdit[]> {
  return json(`${clipsBase}/${encodeURIComponent(clip)}/edits`)
}

export async function startClipEdit(
  clip: string,
  action: ClipAction,
  params: Record<string, unknown> = {},
): Promise<ClipEdit> {
  return json(`${clipsBase}/${encodeURIComponent(clip)}/edits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, params }),
  })
}

export async function getClipEdit(clip: string, id: string): Promise<ClipEdit> {
  return json(`${clipsBase}/${encodeURIComponent(clip)}/edits/${encodeURIComponent(id)}`)
}

export function uploadClips(
  files: File[],
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
): Promise<{ clips: Clip[]; failed: string[] }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'))
    const form = new FormData()
    for (const f of files) form.append('videos', f)
    form.append('timestamps', JSON.stringify(files.map((f) => f.lastModified)))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(clipsBase))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText))
      else reject(uploadError(xhr))
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(form)
  })
}

export async function renameSticky(stickyName: string, title: string): Promise<{ ok: boolean }> {
  return json(`${libraryBase}/${encodeURIComponent(stickyName)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
}

export function libraryStickyVideoUrl(sticky: string, filename: string): string {
  return apiUrl(`${libraryBase}/${encodeURIComponent(sticky)}/videos/${encodeURIComponent(filename)}`)
}

export function libraryStickyPosterUrl(sticky: string, filename: string): string {
  return apiUrl(`${libraryBase}/${encodeURIComponent(sticky)}/videos/${encodeURIComponent(filename)}/poster`)
}

export function getLibrarySticky(name: string): Promise<LibrarySticky> {
  return json(`${libraryBase}/${encodeURIComponent(name)}`)
}

export function applyVideoTimestamps(stickyName: string): Promise<{ applied: string[] }> {
  return json(`${libraryBase}/${encodeURIComponent(stickyName)}/apply-timestamps`, { method: 'POST' })
}

export function uploadToSticky(
  stickyName: string,
  files: File[],
  onProgress?: (pct: number) => void,
): Promise<{ added: string[] }> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    for (const f of files) form.append('videos', f)
    form.append('timestamps', JSON.stringify(files.map((f) => f.lastModified)))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', apiUrl(`${libraryBase}/${encodeURIComponent(stickyName)}/videos`))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText))
      } else {
        reject(uploadError(xhr))
      }
    }
    xhr.onerror = () => reject(new Error('Upload failed'))
    xhr.send(form)
  })
}

// ---------- accounts ----------

/**
 * Accounts a project can belong to — the `<account>` segment of a project's
 * `yyyy-mm-dd-<account>-<title>` directory name. Served from the .ave.json
 * cache so the picker does not wait on a directory scan.
 */
export interface Account {
  account: string
  /** What the account posts, in the owner's words. The edit planners read it. */
  description: string
  /** How this account's ready reels look by default. */
  style?: ReelStyle
}

/**
 * A ready reel's text look. Sizes are pixels at 1080 lines (like the editor's).
 * On an account every field is its default; on a run, a field left out falls
 * back to the account's, and `font` sets both fonts at once.
 */
export interface ReelStyle {
  font?: string | null
  titleFont?: string | null
  titleSize?: number
  titleShadow?: TextShadow | null
  subtitleFont?: string | null
  subtitleSize?: number
  subtitleShadow?: TextShadow | null
  /** Outline width in px at 1080 lines; 0 = none. */
  titleOutline?: number
  subtitleOutline?: number
  /** The box behind the text; null = none. */
  titleBox?: TextBackground | null
  subtitleBox?: TextBackground | null
}

export const REEL_STYLE_SIZES = { title: 72, subtitle: 96 } as const
/** Built-in outline widths (server REEL_STYLE_DEFAULT). */
export const REEL_STYLE_OUTLINES = { title: 3, subtitle: 2 } as const

export async function setAccountStyle(account: string, style: ReelStyle): Promise<Account> {
  return json(`/api/accounts/${encodeURIComponent(account)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ style }),
  })
}

export async function getAccountList(refresh = false): Promise<Account[]> {
  const data = await json<{ accounts: Account[] }>(`/api/accounts${refresh ? '?refresh=1' : ''}`)
  return data.accounts.map((a) => ({ account: a.account, description: a.description ?? '' }))
}

export async function getAccounts(refresh = false): Promise<string[]> {
  return (await getAccountList(refresh)).map((a) => a.account)
}

export async function setAccountDescription(account: string, description: string): Promise<Account> {
  return json(`/api/accounts/${encodeURIComponent(account)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description }),
  })
}

/**
 * A chat started from the home page. The agent asks for what the first message
 * left out, then creates the project and plans the edit, all on the server.
 */
export interface ChatMessage {
  role: 'user' | 'agent'
  text: string
  at: string
  /** Answers to offer as one tap. */
  options?: string[]
  /** The project this message can link to. */
  project?: string
}

export interface Chat {
  id: string
  busy: boolean
  asking: 'account' | 'projectName' | null
  brief: string | null
  project: string | null
  updatedAt: string
  messages: ChatMessage[]
}

export type ChatSummary = Omit<Chat, 'messages'>

export async function getChats(): Promise<ChatSummary[]> {
  return (await json<{ chats: ChatSummary[] }>('/api/chats')).chats
}

export function getChat(id: string): Promise<Chat> {
  return json(`/api/chats/${encodeURIComponent(id)}`)
}

export function startChat(message: string): Promise<Chat> {
  return json('/api/chats', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })
}

export function sendChatMessage(id: string, message: string): Promise<Chat> {
  return json(`/api/chats/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })
}

/** Remember a new account so it is offered before any project uses it. */
export async function addAccount(account: string): Promise<string[]> {
  const data = await json<{ accounts: Account[] }>('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ account }),
  })
  return data.accounts.map((a) => a.account)
}

// ---------- text presets ----------

/**
 * A saved text look, built in the project's settings and applied to text and
 * subtitles. A project setting, not part of the timeline: a look outlives the
 * edit it was made for, so loading an older edit never reverts it.
 */
export interface TextPresetShadow {
  enabled: boolean
  /** Pixels at the project's frame size. Negative dx is left, positive dy down. */
  dx: number
  dy: number
  opacity: number
  /** Six hex digits, no `#`. */
  color: string
}

export interface TextPreset {
  id: string
  /** A look every project has (Soft shadow): applied like any, never edited or deleted. */
  builtin?: boolean
  name: string
  /** Family name, or null for the project's default font. */
  font: string | null
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  color: string
  shadow: TextPresetShadow
  /** The box behind the text, part of the look. */
  background: TextBackground
}

export async function getTextPresets(project: string): Promise<TextPreset[]> {
  const data = await json<{ textPresets: TextPreset[] }>(`/api/projects/${encodeURIComponent(project)}/text-presets`)
  return data.textPresets
}

export async function createTextPreset(project: string, preset: Omit<TextPreset, 'id'>): Promise<TextPreset> {
  const data = await json<{ textPreset: TextPreset }>(`/api/projects/${encodeURIComponent(project)}/text-presets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preset),
  })
  return data.textPreset
}

export async function updateTextPreset(
  project: string,
  id: string,
  preset: Omit<TextPreset, 'id'>,
): Promise<TextPreset> {
  const data = await json<{ textPreset: TextPreset }>(
    `/api/projects/${encodeURIComponent(project)}/text-presets/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(preset),
    },
  )
  return data.textPreset
}

export async function deleteTextPreset(project: string, id: string): Promise<void> {
  await fetch(apiUrl(`/api/projects/${encodeURIComponent(project)}/text-presets/${encodeURIComponent(id)}`), {
    method: 'DELETE',
  })
}

// ---------- project chats ----------

/**
 * A conversation with the editing agent about one project. Unlike the editor's
 * own drawer, this is kept on the server: the messages and the run they asked
 * for survive a reload, which is the point of it on a phone.
 */
export interface ProjectChatMessage {
  role: 'user' | 'agent'
  text: string
  at: string
}

export interface ProjectChatJob {
  id: string
  status: 'running' | 'completed' | 'failed'
  instruction: string
  /** What the run was started with; the run itself may still read frames. */
  vision: boolean
  progress: string | null
  result: { name?: string; summary?: string; filename?: string; answered?: boolean; answer?: string } | null
  error: string | null
  startedAt: string
  finishedAt: string | null
}

export interface ProjectChat {
  id: string
  project: string
  title: string
  createdAt: string
  updatedAt: string
  busy: boolean
  messages: ProjectChatMessage[]
  /** The last run this chat started, or null. */
  job: ProjectChatJob | null
}

export type ProjectChatSummary = Omit<ProjectChat, 'messages' | 'job'> & { running: boolean }

const chatsUrl = (project: string, rest = '') => `/api/projects/${encodeURIComponent(project)}/chats${rest}`

export async function getProjectChats(project: string): Promise<ProjectChatSummary[]> {
  return (await json<{ chats: ProjectChatSummary[] }>(chatsUrl(project))).chats
}

export function getProjectChat(project: string, id: string): Promise<ProjectChat> {
  return json(chatsUrl(project, `/${encodeURIComponent(id)}`))
}

export function startProjectChat(project: string, message: string): Promise<ProjectChat> {
  return json(chatsUrl(project), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  })
}

/** Say something. `run: false` keeps it in the chat without starting an edit. */
export function sendProjectChatMessage(
  project: string,
  id: string,
  message: string,
  opts: { run?: boolean } = {},
): Promise<ProjectChat> {
  return json(chatsUrl(project, `/${encodeURIComponent(id)}/messages`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, run: opts.run !== false }),
  })
}

export function stopProjectChatJob(project: string, id: string): Promise<ProjectChat> {
  return json(chatsUrl(project, `/${encodeURIComponent(id)}/job`), { method: 'DELETE' })
}

/** A freeze frame: the source's frame at `time` held as a short clip. The file it lands as, and its size. */
export async function freezeFrame(
  projectName: string,
  source: string,
  time: number,
  duration?: number,
): Promise<{ filename: string; duration: number; width: number; height: number }> {
  return json(`${base}/${encodeURIComponent(projectName)}/freezes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, time, duration }),
  })
}

const tracksUrl = (project: string, id = '') =>
  `${base}/${encodeURIComponent(project)}/tracks${id ? `/${encodeURIComponent(id)}` : ''}`

/** The selection after one tap or circle, worked out by the server's model. */
export async function selectArea(project: string, step: SelectStep, signal?: AbortSignal): Promise<Outline> {
  const { outline } = await json<{ outline: Outline }>(tracksUrl(project, 'select'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(step),
    signal,
  })
  return outline
}

export async function getCutout(project: string, id: string): Promise<Cutout> {
  return json(`${tracksUrl(project, 'cutouts')}/${encodeURIComponent(id)}`)
}

export async function startTrack(project: string, request: TrackRequest): Promise<TrackJob> {
  return json(tracksUrl(project), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
}

/** Outline a saved cutout again from its own frames: slow, so poll it in the background. */
export async function refineTrack(project: string, cutout: string): Promise<TrackJob> {
  return json(tracksUrl(project, 'refine'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cutout }),
  })
}

export async function getTrack(project: string, id: string): Promise<TrackJob> {
  return json(tracksUrl(project, id))
}

/** Best effort: the answer is empty, and a job already gone is as good as cancelled. */
export async function cancelTrack(project: string, id: string): Promise<void> {
  await fetch(apiUrl(tracksUrl(project, id)), { method: 'DELETE' }).catch(() => {})
}
