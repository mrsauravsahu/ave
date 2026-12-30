import { existsSync, readdirSync, statSync } from 'fs'
import { execFileSync } from 'child_process'
import path from 'path'
import { MEDIA_ROOT } from './ingest.js'

/** Where the extras live. */
export const EXTRAS_DIR = path.join(MEDIA_ROOT, 'clips')

// "Extras" are the small funny bits that go over a video (a flashbang cat, a
// SpongeBob line) and the instants that go under it (a woosh, a notification
// ping). They are loose media files in `<media root>/clips/` (the pool of footage
// is `<media root>/sources/`, a different place). Sub-dirs are never listed.
const VIDEO_RE = /\.(mp4|mov|m4v|webm)$/i
const AUDIO_RE = /\.(mp3|m4a|wav|aac|ogg)$/i

export function extraKind(file) {
  if (VIDEO_RE.test(file)) return 'video'
  if (AUDIO_RE.test(file)) return 'audio'
  return null
}

/** Loose media files in `dir`, sorted by name. Directories and dotfiles are skipped. */
export function listExtras(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.') && extraKind(e.name))
    .map((e) => ({
      file: e.name,
      kind: extraKind(e.name),
      size: statSync(path.join(dir, e.name)).size,
    }))
    .sort((a, b) => a.file.localeCompare(b.file, undefined, { sensitivity: 'base' }))
}

/**
 * The absolute path of the extra called `file`, or null. A name only: anything
 * with a separator (or `..`) is refused so a request cannot climb out of `dir`.
 */
export function resolveExtra(dir, file) {
  if (typeof file !== 'string' || !file || file !== path.basename(file) || file.startsWith('.')) return null
  if (!extraKind(file)) return null
  const full = path.join(dir, file)
  return existsSync(full) && statSync(full).isFile() ? full : null
}

const probed = new Map()

/**
 * Length and picture size of a media file ({ duration, width, height }; width and
 * height are 0 for audio), as the viewer sees it: a clip stored sideways by a
 * rotation tag has its width and height swapped. Cached by size and mtime, since
 * the library list asks for every file each time the sheet opens.
 */
export function probeMedia(file) {
  const st = statSync(file)
  const key = `${file}|${st.size}|${st.mtimeMs}`
  if (probed.has(key)) return probed.get(key)
  let out = { duration: 0, width: 0, height: 0 }
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height:stream_side_data=rotation:stream_tags=rotate:format=duration',
        '-of',
        'json',
        file,
      ],
      { encoding: 'utf-8' },
    )
    const j = JSON.parse(raw)
    const v = j.streams?.[0]
    const rotation = Math.abs(Number(v?.side_data_list?.[0]?.rotation ?? v?.tags?.rotate ?? 0)) % 180
    const [w, h] = [v?.width ?? 0, v?.height ?? 0]
    out = {
      duration: parseFloat(j.format?.duration) || 0,
      width: rotation === 90 ? h : w,
      height: rotation === 90 ? w : h,
    }
  } catch {}
  probed.set(key, out)
  return out
}
