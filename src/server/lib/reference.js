/**
 * A reference reel, fetched with yt-dlp: the video for study, its music as an
 * audio file the edit can use, and that music's beats.
 *
 * Shared by the server route (POST /api/projects/:name/reference), the genai
 * editor's `fetch_reference` tool and the CLI at the bottom of this file, so
 * an agent and a person get the same files in the same places:
 *
 *   <project>/.ave/references/<id>.<ext>   the downloaded reel (not an input)
 *   <project>/public/ref-<id>-music.m4a    its audio, ready for audioClips
 *
 * Instagram, YouTube, TikTok and anything else yt-dlp reads. A login-walled
 * post needs browser cookies: set AVE_YTDLP_COOKIES_BROWSER (e.g. "chrome").
 * Music in someone else's reel is theirs: use it to time an edit, and check
 * the rights (or use the platform's own audio library) before publishing.
 */

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { detectBeats } from '../../genai-editor/beats.js'
import { projectPath, updateAve } from './ave-project.js'

const run = promisify(execFile)
const RATE = 11025

/** yt-dlp's id for a URL, safe as a file name. */
const safeId = (id) =>
  String(id)
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .slice(0, 64)

function cookieArgs() {
  const browser = process.env.AVE_YTDLP_COOKIES_BROWSER
  return browser ? ['--cookies-from-browser', browser] : []
}

/** Metadata only (no download): id, title, uploader, duration, track/artist when the site gives them. */
export async function probeReference(url) {
  const { stdout } = await run('yt-dlp', ['--no-playlist', '-J', ...cookieArgs(), url], { maxBuffer: 1 << 26 })
  const d = JSON.parse(stdout)
  return {
    id: safeId(d.id),
    title: d.title ?? null,
    uploader: d.uploader ?? null,
    duration: d.duration ?? null,
    track: d.track ?? null,
    artist: d.artist ?? null,
    webpage: d.webpage_url ?? url,
  }
}

/**
 * The moment the music hits hardest: the biggest jump in loudness from the
 * second before to the second after, snapped to the nearest beat. That is
 * where a reveal (a grade switch, a title) should land.
 */
export function dropFromLevels(rms, beats, windowsPerSecond = 10) {
  const w = windowsPerSecond
  let best = -Infinity,
    at = null
  for (let k = w; k + w <= rms.length; k++) {
    let before = 0,
      after = 0
    for (let j = 0; j < w; j++) {
      before += rms[k - w + j]
      after += rms[k + j]
    }
    if (after - before > best) {
      best = after - before
      at = k / w
    }
  }
  if (at == null) return null
  const nearest = beats?.length ? beats.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : at
  return Math.round(nearest * 1000) / 1000
}

async function levels(file) {
  const { stdout } = await run(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'],
    { encoding: 'buffer', maxBuffer: 1 << 28 },
  )
  const step = Math.round(RATE / 10) // 0.1 s windows
  const rms = []
  for (let i = 0; (i + step) * 2 <= stdout.length; i += step) {
    let e = 0
    for (let j = 0; j < step; j++) {
      const x = stdout.readInt16LE((i + j) * 2) / 32768
      e += x * x
    }
    rms.push(Math.sqrt(e / step))
  }
  return rms
}

/**
 * Download `url` into the project, extract its music and read the beats.
 * @param projDir  absolute project directory
 * @returns { id, title, uploader, video, music, duration, bpm, beats, drop }
 *          `video` relative to the project, `music` a file name in public/
 */
export async function fetchReference(projDir, url) {
  if (!existsSync(projDir)) throw Object.assign(new Error('Project not found'), { status: 404 })
  const meta = await probeReference(url)
  const refDir = path.join(projDir, '.ave', 'references')
  mkdirSync(refDir, { recursive: true })

  // `<id>.<ext>` only: yt-dlp's leftovers from a failed merge are `<id>.f<format>.<ext>`.
  const downloaded = () =>
    readdirSync(refDir).find((f) => /^[^.]+\.[A-Za-z0-9]+$/.test(f) && f.startsWith(`${meta.id}.`))
  // One progressive file first: Instagram's split DASH streams often 502.
  if (!downloaded()) {
    await run(
      'yt-dlp',
      [
        '--no-playlist',
        '-f',
        'b/bv*+ba',
        '--merge-output-format',
        'mp4',
        ...cookieArgs(),
        '-o',
        path.join(refDir, `${meta.id}.%(ext)s`),
        url,
      ],
      { maxBuffer: 1 << 26 },
    )
  }
  const video = downloaded()
  if (!video) throw new Error(`yt-dlp produced no file for ${url}`)
  const videoPath = path.join(refDir, video)

  const music = `ref-${meta.id}-music.m4a`
  const musicPath = path.join(projDir, 'public', music)
  mkdirSync(path.dirname(musicPath), { recursive: true })
  await run('ffmpeg', ['-v', 'error', '-y', '-i', videoPath, '-vn', '-c:a', 'aac', '-b:a', '256k', musicPath])

  // A project made from a reference reel renders with that reel's music when it
  // has no edit of its own (see sourcesTimeline). One already chosen is kept.
  const name = path.basename(projDir)
  if (path.resolve(projDir) === path.resolve(projectPath(name))) {
    updateAve(name, (ave) => {
      ave.backgroundMusic ??= `public/${music}`
      return ave
    })
  }

  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    musicPath,
  ])
  const beatInfo = await detectBeats(musicPath)
  const beats = (beatInfo?.beats ?? []).map((b) => Math.round(b * 1000) / 1000)
  return {
    ...meta,
    video: path.relative(projDir, videoPath),
    music,
    duration: Number(stdout) || meta.duration,
    bpm: beatInfo?.bpm ? Math.round(beatInfo.bpm * 10) / 10 : null,
    beats,
    drop: dropFromLevels(await levels(musicPath), beats),
  }
}

// CLI: node src/server/lib/reference.js <project-dir> <url>
if (import.meta.url === `file://${process.argv[1]}`) {
  const [projDir, url] = process.argv.slice(2)
  if (!projDir || !url) {
    console.error('usage: node src/server/lib/reference.js <project-dir> <url>')
    process.exit(2)
  }
  fetchReference(path.resolve(projDir), url)
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e.message)
      process.exit(1)
    })
}
