import { Router } from 'express'
import {
  existsSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  createWriteStream,
  statSync,
  rmSync,
} from 'fs'
import path from 'path'
import { execFileSync, spawn } from 'child_process'
import {
  runStage,
  getLog,
  isRunning,
  killStage,
  projectPath,
  listRenders,
  getRunningRenderId,
  runningTask,
  subtitlePart,
} from '../lib/pipeline.js'
import { DEFAULT_TEMPLATE } from '../lib/constants.js'
import { getRenderThumbnail, sendPoster, sendFilmstrip, sendFilmChunk, filmAspect } from '../lib/posters.js'
import { ASPECTS, readAspect } from '../lib/aspects.js'
import { AUDIO_CLEAN, audioCleanOf } from '../lib/audio-clean.js'
import { readAve, updateAve, musicFiles, backgroundMusicOf, projectOrigin } from '../lib/ave-project.js'
import { normalizeSourceCrop, sourceCropOf } from '../lib/source-crop.js'
import { hasHdrTransfer } from '../lib/hdr-preview.js'
import { syncOffset } from '../lib/source-sync.js'
import { logger, since } from '../lib/log.js'
import { prepState } from '../lib/render-prep.js'
import { listProxies, readyProxy, startProxies, stopProxies } from '../lib/source-proxies.js'

const log = logger('renders')

const router = Router({ mergeParams: true })

function videoFiles(projName) {
  const publicDir = path.join(projectPath(projName), 'public')
  if (!existsSync(publicDir)) return []
  return readdirSync(publicDir).filter((f) => /\.(mp4|mov|avi|mkv|webm)$/i.test(f))
}

// Media lengths, measured once per file version (size + mtime): /status is
// polled, and ffprobe on every poll would be slow on long sources.
const durationCache = new Map()
const MEDIA_RE = /\.(mp4|mov|avi|mkv|webm|m4a|mp3|wav|aac|ogg|flac)$/i

/**
 * Seconds of playable media in a file. For video, the video stream's length:
 * the container can run longer (an audio track a few frames longer), and a
 * clip trimmed to the container's end would show nothing at its tail.
 */
function mediaDuration(file) {
  let st
  try {
    st = statSync(file)
  } catch {
    return null
  }
  const key = `${st.size}:${st.mtimeMs}`
  const hit = durationCache.get(file)
  if (hit?.key === key) return hit.seconds
  let seconds = null
  try {
    const out = JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=duration:format=duration',
          '-of',
          'json',
          file,
        ],
        { encoding: 'utf8' },
      ),
    )
    const n = Number(out.streams?.[0]?.duration ?? out.format?.duration)
    seconds = Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null
  } catch {
    /* unreadable file: no length */
  }
  durationCache.set(file, { key, seconds })
  return seconds
}

/** Length of every video and audio file in the project's public/, by file name. */
function mediaDurations(projName) {
  const dir = publicDir(projName)
  if (!existsSync(dir)) return {}
  const out = {}
  for (const f of readdirSync(dir)) if (MEDIA_RE.test(f)) out[f] = mediaDuration(path.join(dir, f))
  return out
}

/** Width over height of every video in the project's public/, as the filmstrip draws it. */
function mediaAspects(projName) {
  const dir = publicDir(projName)
  if (!existsSync(dir)) return {}
  const out = {}
  for (const f of videoFiles(projName)) out[f] = filmAspect(path.join(dir, f))
  return out
}

// Which sources are HDR. The render corrects an HLG clip to BT.709 before
// anything else touches it, so the editor has to know which clips need the same
// correction shown in the preview -- otherwise the render comes out graded and
// the preview does not. Cached like the durations: /status is polled.
const colorCache = new Map()

function isHdrFile(file) {
  let st
  try {
    st = statSync(file)
  } catch {
    return false
  }
  const key = `${st.size}:${st.mtimeMs}`
  const hit = colorCache.get(file)
  if (hit?.key === key) return hit.hdr
  let hdr = false
  try {
    hdr = hasHdrTransfer(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=color_primaries,color_transfer',
          '-of',
          'csv=p=0',
          file,
        ],
        { encoding: 'utf8' },
      ).trim(),
    )
  } catch {
    /* unreadable file: not HDR as far as anything here is concerned */
  }
  colorCache.set(file, { key, hdr })
  return hdr
}

/** The project's HDR video sources, by file name. */
function hdrSources(projName) {
  const dir = publicDir(projName)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => /\.(mp4|mov|avi|mkv|webm)$/i.test(f) && isHdrFile(path.join(dir, f)))
}

function publicDir(projName) {
  return path.join(projectPath(projName), 'public')
}

/** A name that does not already exist in `dir`, by suffixing -2, -3, ... */
function freeName(dir, fileName) {
  const ext = path.extname(fileName)
  const stem = fileName.slice(0, -ext.length || undefined)
  let candidate = fileName
  let n = 2
  while (existsSync(path.join(dir, candidate))) candidate = `${stem}-${n++}${ext}`
  return candidate
}

/** Rename every reference to a source filename inside an editor state object. */
function renameReferences(state, oldFile, newFile) {
  if (!state || typeof state !== 'object') return
  if (Array.isArray(state.clips)) {
    for (const c of state.clips) if (c.source === oldFile) c.source = newFile
  }
  if (Array.isArray(state.audioClips)) {
    for (const a of state.audioClips) if (a.filename === oldFile) a.filename = newFile
  }
}

// POST /api/projects/:name/subtitles
// Optional body: { file: "filename.mp4" } to process a single file, and with it
// `ranges: [{ start, end }]` (seconds of that source) to transcribe only those
// stretches again and keep the rest of its transcript (the editor's retry).
router.post('/subtitles', async (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  if (isRunning(name)) return res.status(409).json({ error: `Busy (${runningTask(name)}), try again when it finishes` })

  const { file, language, ranges } = req.body ?? {}
  const spans = Array.isArray(ranges)
    ? ranges
        .map((r) => [Number(r?.start), Number(r?.end)])
        .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s && s >= 0)
    : []
  if (ranges && !file) return res.status(400).json({ error: 'ranges need a file' })
  if (ranges && !spans.length) return res.status(400).json({ error: 'No valid ranges' })
  const files = file ? [path.join(publicDir(name), file)] : videoFiles(name).map((f) => path.join(publicDir(name), f))

  if (files.length === 0) return res.status(400).json({ error: 'No video files found in project public/' })

  const extraArgs = language ? ['--language', language] : []
  res.json({ started: true, task: 'subtitles' })
  const env = spans.length
    ? { AVE_SUBTITLE_RANGES: spans.map(([s, e]) => `${s.toFixed(3)}-${e.toFixed(3)}`).join(',') }
    : {}
  runStage({ projectName: name, task: 'subtitles', inputFiles: files, extraArgs, env }).catch(() => {})
})

// POST /api/projects/:name/subtitles/part { file, start, end } — hear a short part of a
// source again and answer with its words, [{ start, end, text }] in source seconds. Nothing
// is written: the editor puts them on a subtitle row of their own in the edit.
const MAX_PART = 120
router.post('/subtitles/part', async (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const file = String(req.body?.file ?? '')
  if (!file || file !== path.basename(file) || !existsSync(path.join(publicDir(name), file)))
    return res.status(404).json({ error: 'Source not found' })
  const start = Number(req.body?.start),
    end = Number(req.body?.end)
  if (!(start >= 0) || !(end > start))
    return res.status(400).json({ error: 'start and end are seconds of the source, end after start' })
  if (end - start > MAX_PART) return res.status(400).json({ error: `Pick ${MAX_PART} seconds or less` })
  if (isRunning(name)) return res.status(409).json({ error: `Busy (${runningTask(name)}), try again when it finishes` })
  try {
    res.json({ words: await subtitlePart(name, file, start, end) })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/projects/:name/srt/:video — read subtitle SRT (prefers .subtitle.srt over .srt)
router.get('/srt/:video', (req, res) => {
  const { name, video } = req.params
  const base = path.join(publicDir(name), video.replace(/\.[^.]+$/, ''))
  const subtitleSrt = base + '.subtitle.srt'
  const fallbackSrt = base + '.srt'
  const srtPath = existsSync(subtitleSrt) ? subtitleSrt : fallbackSrt
  if (!existsSync(srtPath)) return res.status(404).json({ error: 'SRT file not found' })
  const content = readFileSync(srtPath, 'utf-8')
  res.json({ content })
})

// PUT /api/projects/:name/srt/:video — write subtitle SRT (writes to whichever file GET reads from)
router.put('/srt/:video', (req, res) => {
  const { name, video } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const base = path.join(publicDir(name), video.replace(/\.[^.]+$/, ''))
  const subtitleSrt = base + '.subtitle.srt'
  const fallbackSrt = base + '.srt'
  const srtPath = existsSync(subtitleSrt) ? subtitleSrt : fallbackSrt
  const { content } = req.body ?? {}
  if (typeof content !== 'string') return res.status(400).json({ error: 'Missing content' })
  writeFileSync(srtPath, content, 'utf-8')
  res.json({ ok: true })
})

// POST /api/projects/:name/project — copy the project template in (blocking)
router.post('/project', async (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const template = req.body?.template ?? DEFAULT_TEMPLATE

  const exitCode = await runStage({ projectName: name, task: 'project', inputFiles: [], template })
  const log = await getLog(name)
  res.json({ done: true, exitCode, log })
})

// POST /api/projects/:name/reorder — set video input order
router.post('/reorder', (req, res) => {
  const { name } = req.params
  const { order } = req.body ?? {}
  if (!Array.isArray(order)) return res.status(400).json({ error: 'order must be an array' })

  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })

  updateAve(name, (ave) => {
    ave.inputOrder = order
    return ave
  })
  res.json({ ok: true })
})

// POST /api/projects/:name/remove-input — soft-delete a video to public/removed/
router.post('/remove-input', (req, res) => {
  const { name } = req.params
  const { file } = req.body ?? {}
  if (!file) return res.status(400).json({ error: 'file is required' })

  const pubDir = publicDir(name)
  const removedDir = path.join(pubDir, 'removed')
  if (!existsSync(removedDir)) mkdirSync(removedDir, { recursive: true })

  const baseName = path.basename(file, path.extname(file))
  const extensions = [path.extname(file), '.srt', '.subtitle.srt', '.wav']
  const moved = []

  for (const ext of extensions) {
    const src = path.join(pubDir, baseName + ext)
    if (existsSync(src)) {
      renameSync(src, path.join(removedDir, baseName + ext))
      moved.push(baseName + ext)
    }
  }

  // Drop it from the render order too, so a removed file is not expected back.
  if (existsSync(projectPath(name))) {
    updateAve(name, (ave) => {
      ave.inputOrder = (ave.inputOrder ?? []).filter((f) => f !== file)
      return ave
    })
  }

  res.json({ ok: true, moved })
})

// POST /api/projects/:name/restore-input — move a file back from public/removed/ to public/
router.post('/restore-input', (req, res) => {
  const { name } = req.params
  const { file } = req.body ?? {}
  if (!file) return res.status(400).json({ error: 'file is required' })

  const pubDir = publicDir(name)
  const removedDir = path.join(pubDir, 'removed')
  const baseName = path.basename(file, path.extname(file))
  const extensions = [path.extname(file), '.srt', '.subtitle.srt', '.wav']
  const restored = []

  for (const ext of extensions) {
    const src = path.join(removedDir, baseName + ext)
    if (existsSync(src)) {
      renameSync(src, path.join(pubDir, baseName + ext))
      restored.push(baseName + ext)
    }
  }

  res.json({ ok: true, restored })
})

// POST /api/projects/:name/rename-input — rename a source video and update references
router.post('/rename-input', (req, res) => {
  const { name } = req.params
  const { file, newName } = req.body ?? {}
  if (!file || typeof newName !== 'string' || !newName.trim()) {
    return res.status(400).json({ error: 'file and newName are required' })
  }

  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })

  const pubDir = publicDir(name)
  const oldPath = path.join(pubDir, file)
  if (!existsSync(oldPath)) return res.status(404).json({ error: 'File not found' })

  const cleanNew = path.basename(newName.trim())
  const ext = path.extname(file)
  const newExt = path.extname(cleanNew) || ext
  let finalName = path.basename(cleanNew, newExt) + newExt
  if (finalName === file) return res.json({ ok: true, oldName: file, newName: file })

  if (existsSync(path.join(pubDir, finalName))) {
    finalName = freeName(pubDir, finalName)
  }

  const oldBase = path.basename(file, ext)
  const newBase = path.basename(finalName, newExt)

  // Rename the video and any sidecar files sharing the same basename.
  for (const f of readdirSync(pubDir)) {
    const fPath = path.join(pubDir, f)
    if (!statSync(fPath).isFile()) continue
    if (f === file || f.startsWith(oldBase + '.')) {
      const rest = f.slice(oldBase.length)
      renameSync(fPath, path.join(pubDir, newBase + rest))
    }
  }

  // Update every place the filename is stored.
  updateAve(name, (ave) => {
    ave.inputOrder = (ave.inputOrder ?? []).map((f) => (f === file ? finalName : f))
    renameReferences(ave, file, finalName)
    for (const edit of ave.edits ?? []) renameReferences(edit.state, file, finalName)
    if (ave.sourceCrops && Object.hasOwn(ave.sourceCrops, file)) {
      ave.sourceCrops[finalName] = ave.sourceCrops[file]
      delete ave.sourceCrops[file]
    }
    if (ave.sourceNames) {
      if (Object.hasOwn(ave.sourceNames, file)) {
        ave.sourceNames[finalName] = ave.sourceNames[file]
        delete ave.sourceNames[file]
      }
    }
    return ave
  })

  // Keep ingestion provenance in sync.
  const ingestionDir = path.join(projDir, '__ingestion')
  if (existsSync(ingestionDir)) {
    for (const id of readdirSync(ingestionDir)) {
      const sourceJsonPath = path.join(ingestionDir, id, 'source.json')
      if (!existsSync(sourceJsonPath)) continue
      try {
        const meta = JSON.parse(readFileSync(sourceJsonPath, 'utf-8'))
        if (meta.publicName === file) {
          meta.publicName = finalName
          writeFileSync(sourceJsonPath, JSON.stringify(meta, null, 2) + '\n', 'utf-8')
        }
      } catch {}
    }
  }

  res.json({ ok: true, oldName: file, newName: finalName })
})

// PUT /api/projects/:name/sources/:file/crop — crop a source for preview and
// render, as { x, y, width, height } fractions of its frame. The file itself is
// left as it is. A crop covering the whole frame clears it.
router.put('/sources/:file/crop', (req, res) => {
  const { name, file } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  if (file !== path.basename(file) || !existsSync(path.join(publicDir(name), file))) {
    return res.status(404).json({ error: 'Source not found' })
  }
  const { x, y, width, height } = req.body ?? {}
  if (![x, y, width, height].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return res.status(400).json({ error: 'x, y, width and height (fractions of the frame) are required' })
  }
  const crop = normalizeSourceCrop({ x, y, width, height })
  updateAve(name, (ave) => {
    ave.sourceCrops = { ...(ave.sourceCrops ?? {}) }
    if (crop) ave.sourceCrops[file] = crop
    else delete ave.sourceCrops[file]
    return ave
  })
  res.json({ crop })
})

// DELETE /api/projects/:name/sources/:file/crop — show the whole source again
router.delete('/sources/:file/crop', (req, res) => {
  const { name, file } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  updateAve(name, (ave) => {
    if (ave.sourceCrops) delete ave.sourceCrops[file]
    return ave
  })
  res.json({ crop: null })
})

// POST /api/projects/:name/audio-center — center audio for a rendered output
router.post('/audio-center', (req, res) => {
  const { name } = req.params
  const { renderId } = req.body ?? {}
  if (!renderId) return res.status(400).json({ error: 'renderId is required' })

  const filePath = path.join(projectPath(name), 'out', `render-${renderId}.mp4`)
  if (!existsSync(filePath)) return res.status(404).json({ error: 'Render output not found' })

  const logStream = createWriteStream(path.join(projectPath(name), 'pipeline.log'), { flags: 'a' })
  logStream.write(`\n=== [${new Date().toISOString()}] task: audio-center (render-${renderId}) ===\n`)

  // The same mono mix as `both` below: a clip recorded on one channel is heard in both ears.
  const outFile = path.join(projectPath(name), 'out', `render-${renderId}.audio-centered.mp4`)
  const pan = 'pan=stereo|c0=0.5*FL+0.5*FR|c1=0.5*FL+0.5*FR'
  const proc = spawn('ffmpeg', ['-y', '-i', filePath, '-af', pan, '-c:v', 'copy', outFile])
  // Without a listener, a program that cannot start takes the whole server down.
  proc.on('error', (err) =>
    log.error({ project: name, renderId, err: err.message }, `${name}: audio-center could not run: ${err.message}`),
  )
  proc.stdout.on('data', (d) => logStream.write(d))
  proc.stderr.on('data', (d) => logStream.write(d))
  proc.on('close', (code) => {
    logStream.write(`\n=== audio-center exited with code ${code} ===\n`)
    logStream.end()
  })

  res.json({ started: true })
})

// POST /api/projects/:name/channel-center — mix the two channels of a rendered output
// body: { renderId, channel: 'left' | 'right' | 'both' }   <- fixed presets
//    or { renderId, left: 0..2, right: 0..2 }               <- weighted percentage mix
//
// The weighted form is the same idea as the presets with a level per source channel
// instead of a fixed one, so the two share this route. Both sources land in both ears
// (a helmet rig records two sources, not a stereo image) and the limiter keeps the sum
// off the ceiling, matching the editor's pre-render mix.
router.post('/channel-center', (req, res) => {
  const { name } = req.params
  const { renderId, channel, left, right } = req.body ?? {}
  if (!renderId) return res.status(400).json({ error: 'renderId is required' })

  const inFile = path.join(projectPath(name), 'out', `render-${renderId}.mp4`)
  if (!existsSync(inFile)) return res.status(404).json({ error: 'Render output not found' })

  const clampGain = (v) => Math.max(0, Math.min(2, Number(v)))
  let outFile, panFilter, task
  if (typeof left === 'number' && typeof right === 'number') {
    const l = clampGain(left)
    const r = clampGain(right)
    // One deterministic output per render, so repeated applies overwrite rather than
    // pile up a file per slider drag.
    outFile = path.join(projectPath(name), 'out', `render-${renderId}.mixed.mp4`)
    panFilter = `pan=stereo|c0=${l}*FL+${r}*FR|c1=${l}*FL+${r}*FR,alimiter=limit=0.94:level=disabled`
    task = `channel-mix-l${l}-r${r}`
  } else {
    if (!['left', 'right', 'both'].includes(channel)) {
      return res.status(400).json({ error: 'channel must be left, right, or both, or send left/right gains' })
    }
    outFile = path.join(projectPath(name), 'out', `render-${renderId}.${channel}-centered.mp4`)
    panFilter =
      channel === 'left'
        ? 'pan=stereo|c0=FL|c1=FL'
        : channel === 'right'
          ? 'pan=stereo|c0=FR|c1=FR'
          : 'pan=stereo|c0=0.5*FL+0.5*FR|c1=0.5*FL+0.5*FR'
    task = `channel-center-${channel}`
  }

  const logStream = createWriteStream(path.join(projectPath(name), 'pipeline.log'), { flags: 'a' })
  logStream.write(`\n=== [${new Date().toISOString()}] task: ${task} (render-${renderId}) ===\n`)

  const t0 = performance.now()
  log.info({ project: name, renderId, task }, `${name}: ${task} of render ${renderId} started`)
  const proc = spawn('ffmpeg', ['-y', '-i', inFile, '-af', panFilter, '-c:v', 'copy', outFile])
  proc.stdout.on('data', (d) => logStream.write(d))
  proc.stderr.on('data', (d) => logStream.write(d))
  proc.on('error', (err) =>
    log.error({ project: name, renderId, task, err: err.message }, `${name}: ${task} could not run: ${err.message}`),
  )
  proc.on('close', (code) => {
    logStream.write(`\n=== ${task} exited with code ${code} ===\n`)
    logStream.end()
    const ms = since(t0)
    if (code === 0)
      log.info({ project: name, renderId, task, ms }, `${name}: ${task} of render ${renderId} finished in ${ms}ms`)
    else
      log.error(
        { project: name, renderId, task, code, ms },
        `${name}: ${task} of render ${renderId} failed with code ${code} after ${ms}ms (see pipeline.log)`,
      )
  })

  res.json({ started: true })
})

// GET /api/projects/:name/renders/:id/:channel-centered — download channel-centered render
;['left', 'right', 'both'].forEach((channel) => {
  router.get(`/renders/:id/${channel}-centered`, (req, res) => {
    const { name, id } = req.params
    const outputPath = path.join(projectPath(name), 'out', `render-${id}.${channel}-centered.mp4`)
    if (!existsSync(outputPath)) return res.status(404).json({ error: `${channel}-centered video not found` })
    res.download(outputPath, `${name}-${id}-${channel}-centered.mp4`)
  })
})

// GET /api/projects/:name/renders/:id/mixed — download the weighted channel mix
router.get('/renders/:id/mixed', (req, res) => {
  const { name, id } = req.params
  const outputPath = path.join(projectPath(name), 'out', `render-${id}.mixed.mp4`)
  if (!existsSync(outputPath)) return res.status(404).json({ error: 'Mixed video not found' })
  res.download(outputPath, `${name}-${id}-mixed.mp4`)
})

// POST /api/projects/:name/stop — kill the running stage
router.post('/stop', (req, res) => {
  const { name } = req.params
  if (!isRunning(name)) return res.status(409).json({ error: 'Nothing is running' })
  killStage(name)
  res.json({ stopped: true })
})

// GET /api/projects/:name/subtitle-vtt/:video — serve subtitle.srt as WebVTT
router.get('/subtitle-vtt/:video', (req, res) => {
  const { name, video } = req.params
  const base = path.basename(video, path.extname(video))
  const srtPath = path.join(publicDir(name), `${base}.subtitle.srt`)
  if (!existsSync(srtPath)) return res.status(404).json({ error: 'Subtitle file not found' })

  const srt = readFileSync(srtPath, 'utf-8')
  // Convert SRT to WebVTT: replace comma decimal separator in timestamps, add WEBVTT header
  const vtt = 'WEBVTT\n\n' + srt.replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')

  res.setHeader('Content-Type', 'text/vtt; charset=utf-8')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.send(vtt)
})

// GET /api/projects/:name/config — the renderer's inputs, derived from ave.json
// and merged with the subtitle style parsed out of config.mlt.
//
// The props used to be a generated config.json in the project directory. What
// the UI actually reads here is `composition` (for the frame) and
// `subtitleStyle` (for the caption CSS), so those are what it returns.
router.get('/config', (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const ave = readAve(name)
  const config = {
    composition: { width: 2160, height: 3840, fps: 30 },
    inputOrder: ave.inputOrder ?? [],
    videos: (ave.inputOrder ?? []).map((src) => ({
      src,
      srtPath: `${src.replace(/\.[^.]+$/, '')}.srt`,
      videoFit: 'contain',
    })),
  }

  // Parse subtitle style from config.mlt if present
  try {
    const mltFile = path.join(projectPath(name), 'config.mlt')
    if (existsSync(mltFile)) {
      const mlt = readFileSync(mltFile, 'utf-8')
      // The face filter, not the first subtitle filter: the box and the shadow
      // copies come before it (drawn under it), and their colour is transparent
      // or the shadow's black. Reading the first one made the preview's text
      // black, while the render drew it white.
      const subtitleFilter =
        mlt.match(/<!-- Subtitles -->\s*<filter[^>]*mlt_service="subtitle"[^>]*>([\s\S]*?)<\/filter>/) ??
        [...mlt.matchAll(/<filter[^>]*mlt_service="subtitle"[^>]*>([\s\S]*?)<\/filter>/g)].at(-1)
      if (subtitleFilter) {
        const block = subtitleFilter[1]
        const prop = (key) => {
          const m = block.match(new RegExp(`<property name="${key}">(.*?)<\\/property>`))
          return m ? m[1].trim() : null
        }
        const fgHex = prop('fgcolour') // e.g. "0xffffffff"
        const olHex = prop('olcolour') // e.g. "0x000000ff"
        config.subtitleStyle = {
          fontFamily: prop('family'),
          fontSize: prop('size') ? Number(prop('size')) : null,
          color: fgHex ? `#${fgHex.replace(/^0x/, '').slice(0, 6)}` : null,
          outlineColor: olHex ? `#${olHex.replace(/^0x/, '').slice(0, 6)}` : null,
          halign: prop('halign'),
        }
      }
    }
  } catch {
    // A missing or unreadable config.mlt just means no caption style to report.
  }

  res.json(config)
})

// GET /api/projects/:name/status
router.get('/status', async (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })

  const projDir = projectPath(name)
  const pubDir = publicDir(name)
  const renders = listRenders(name)
  const ave = readAve(name)
  const hasAnyOutput = renders.some((r) => r.hasOutput)
  const vFiles = videoFiles(name)
  // config.json used to be the "has been configured" marker; inputOrder in
  // ave.json now carries that, and it is what the render above actually uses.
  const hasConfig = (ave.inputOrder ?? []).length > 0
  const status =
    hasAnyOutput && !isRunning(name)
      ? 'rendered'
      : hasConfig
        ? 'configured'
        : vFiles.length > 0
          ? 'uploaded'
          : existsSync(pubDir)
            ? 'empty'
            : 'created'

  // Per-video subtitle status, in inputOrder first, then anything else in public/
  const order = ave.inputOrder ?? []
  const orderedFiles = [...order.filter((f) => vFiles.includes(f)), ...vFiles.filter((f) => !order.includes(f))]
  const videos = orderedFiles.map((f) => {
    const base = path.basename(f, path.extname(f))
    const segPath = path.join(pubDir, `${base}.segments.json`)
    let segments = null
    if (existsSync(segPath)) {
      try {
        segments = JSON.parse(readFileSync(segPath, 'utf-8')).segments
      } catch {}
    }
    return {
      name: f,
      hasSrt: existsSync(path.join(pubDir, `${base}.srt`)),
      hasJson: [`${base}.srt`, `${base}.json`, `${base}.subtitle.srt`].some((c) => existsSync(path.join(pubDir, c))),
      segments,
      crop: sourceCropOf(ave, f),
    }
  })

  const removedDir = path.join(pubDir, 'removed')
  const removedVideos = existsSync(removedDir)
    ? readdirSync(removedDir).filter((f) => /\.(mp4|mov|avi|mkv|webm)$/i.test(f))
    : []

  const published = ave.settings?.published === true
  const aspectRatio = readAspect(ave)

  const log = await getLog(name, 60)
  // Background music plays only under a render with no edit; a missing file
  // reads as none, the way the render treats it.
  const backgroundMusic = backgroundMusicOf(name, ave)

  // A render still baking its sources is not in pipeline's `running` yet, but it
  // is a render in progress: the next Render is refused until it ends.
  const prep = prepState(name)
  res.json({
    name,
    busy: isRunning(name) || !!prep,
    busyTask: runningTask(name) ?? (prep ? 'render' : null),
    baking: prep,
    origin: projectOrigin(name, ave),
    status,
    log,
    videos,
    removedVideos,
    renders,
    published,
    aspectRatio,
    audioClean: audioCleanOf(ave.settings?.audioClean),
    backgroundMusic,
    musicFiles: musicFiles(name),
    mediaDurations: mediaDurations(name),
    mediaAspects: mediaAspects(name),
    hdrSources: hdrSources(name),
  })
})

// PATCH /api/projects/:name/published — mark the project published (or back to unpublished)
router.patch('/published', (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const { published } = req.body ?? {}
  if (typeof published !== 'boolean') return res.status(400).json({ error: 'published must be a boolean' })
  updateAve(name, (ave) => {
    ave.settings.published = published
    return ave
  })
  res.json({ ok: true, published })
})

// GET /api/projects/:name/source-offsets?from=<A>&to=<B> — how two recordings
// line up: { offset, method, how } with time in B = time in A + offset, found
// from their sound or their start times (lib/source-sync.js, no model). 422
// with { error } when neither works.
router.get('/source-offsets', (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const from = path.basename(String(req.query.from ?? ''))
  const to = path.basename(String(req.query.to ?? ''))
  for (const f of [from, to]) {
    if (!f || !existsSync(path.join(publicDir(name), f)))
      return res.status(404).json({ error: `Source not found: ${f}` })
  }
  const result = syncOffset(projectPath(name), from, to)
  if (result.error) return res.status(422).json(result)
  res.json(result)
})

// PATCH /api/projects/:name/background-music — { file: "public/<music>" | null }
// null (None) removes the key, so a project without music has no backgroundMusic.
router.patch('/background-music', (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const file = req.body?.file ?? null
  if (file !== null && !musicFiles(name).includes(file)) {
    return res
      .status(400)
      .json({ error: 'file must be music in the project\'s public/ folder ("public/<file>"), or null' })
  }
  updateAve(name, (ave) => {
    if (file === null) delete ave.backgroundMusic
    else ave.backgroundMusic = file
    return ave
  })
  res.json({ ok: true, backgroundMusic: file })
})

// PATCH /api/projects/:name/aspect — save the clips' aspect ratio (4:3 etc.)
router.patch('/aspect', (req, res) => {
  const { name } = req.params
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const { aspect } = req.body ?? {}
  if (!Object.hasOwn(ASPECTS, aspect))
    return res.status(400).json({ error: `aspect must be one of ${Object.keys(ASPECTS).join(', ')}` })
  updateAve(name, (ave) => {
    ave.settings.aspectRatio = aspect
    return ave
  })
  res.json({ ok: true, aspect })
})

// GET /api/projects/:name/audio-clean/presets — the cleanup presets a project can pick
router.get('/audio-clean/presets', (req, res) => {
  res.json(Object.entries(AUDIO_CLEAN).map(([id, { label }]) => ({ id, label })))
})

// PATCH /api/projects/:name/audio-clean — save the project's audio cleanup preset.
// It applies to renders started after this; each render records the preset it used.
router.patch('/audio-clean', (req, res) => {
  const { name } = req.params
  if (!existsSync(projectPath(name))) return res.status(404).json({ error: 'Project not found' })
  const { preset } = req.body ?? {}
  if (!Object.hasOwn(AUDIO_CLEAN, preset))
    return res.status(400).json({ error: `preset must be one of ${Object.keys(AUDIO_CLEAN).join(', ')}` })
  updateAve(name, (ave) => {
    ave.settings.audioClean = preset
    return ave
  })
  res.json({ ok: true, preset })
})

// GET /api/projects/:name/public/:file — serve a file from the project's public dir (for thumbnails)
router.get('/public/:file', (req, res) => {
  const { name, file } = req.params
  const filePath = path.join(publicDir(name), file)
  if (!existsSync(filePath)) return res.status(404).json({ error: 'File not found' })
  res.sendFile(filePath)
})

// Proxies: small copies of the sources for the editor preview (lib/source-proxies.js).
// The render never reads them.
router.use('/proxies', (req, res, next) => {
  if (!existsSync(projectPath(req.params.name))) return res.status(404).json({ error: 'Project not found' })
  next()
})

// GET /api/projects/:name/proxies — every source and the state of its proxy
router.get('/proxies', (req, res) => res.json({ proxies: listProxies(req.params.name) }))

// POST /api/projects/:name/proxies — make the missing ones, one at a time
router.post('/proxies', (req, res) => res.status(202).json({ proxies: startProxies(req.params.name) }))

// DELETE /api/projects/:name/proxies/queue — stop making them; finished ones stay
router.delete('/proxies/queue', (req, res) => res.json({ proxies: stopProxies(req.params.name) }))

// GET /api/projects/:name/proxies/:file — play a source's proxy
router.get('/proxies/:file', (req, res) => {
  const file = readyProxy(req.params.name, req.params.file)
  if (!file) return res.status(404).json({ error: 'No proxy for this source' })
  res.sendFile(file, { dotfiles: 'allow' })
})

// GET /api/projects/:name/public/:file/poster — cached first frame for list thumbnails
router.get('/public/:file/poster', (req, res) => {
  const { name, file } = req.params
  sendPoster(res, path.join(publicDir(name), path.basename(file)))
})

// GET /api/projects/:name/public/:file/filmstrip?frames=N — N thumbnails side by side, for a timeline clip
router.get('/public/:file/filmstrip', (req, res) => {
  const { name, file } = req.params
  sendFilmstrip(res, path.join(publicDir(name), path.basename(file)), req.query.frames)
})

// GET /api/projects/:name/public/:file/filmchunk?start=S&step=D&frames=N — N thumbnails at the
// picture's own shape, D seconds apart from S: the part of a timeline clip that is on screen
router.get('/public/:file/filmchunk', (req, res) => {
  const { name, file } = req.params
  const source = path.join(publicDir(name), path.basename(file))
  // Frames are decoded from the small proxy when there is one: the picture is the same, the decode far cheaper.
  sendFilmChunk(res, source, req.query, readyProxy(name, path.basename(file)) ?? source)
})

// GET /api/projects/:name/renders/:id/output — download a specific render
router.get('/renders/:id/output', (req, res) => {
  const { name, id } = req.params
  const outputPath = path.join(projectPath(name), 'out', `render-${id}.mp4`)
  if (!existsSync(outputPath)) return res.status(404).json({ error: 'Rendered video not found' })
  res.download(outputPath, `${name}-${id}.mp4`)
})

// GET /api/projects/:name/renders/:id/thumbnail — the render's first frame (its
// title card) as a JPEG; ?download=1 saves it as a file.
router.get('/renders/:id/thumbnail', async (req, res) => {
  const { name, id } = req.params
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Invalid render id' })
  const video = path.join(projectPath(name), 'out', `render-${id}.mp4`)
  if (!existsSync(video)) return res.status(404).json({ error: 'Rendered video not found' })
  try {
    const jpg = await getRenderThumbnail(video)
    if (req.query.download) return res.download(jpg, `${name}-${id}-thumbnail.jpg`)
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.sendFile(jpg)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/projects/:name/renders/:id/audio-centered — download audio-centered render
router.get('/renders/:id/audio-centered', (req, res) => {
  const { name, id } = req.params
  const outputPath = path.join(projectPath(name), 'out', `render-${id}.audio-centered.mp4`)
  if (!existsSync(outputPath)) return res.status(404).json({ error: 'Audio-centered video not found' })
  res.download(outputPath, `${name}-${id}-audio-centered.mp4`)
})

// DELETE /api/projects/:name/renders/:id — remove a render: its video, the
// centered/mixed variants and posters made from it, its log and its record.
router.delete('/renders/:id', (req, res) => {
  const { name, id } = req.params
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Invalid render id' })
  const projDir = projectPath(name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  if (getRunningRenderId(name) === id) return res.status(409).json({ error: 'Stop the render before deleting it' })
  if (!listRenders(name).some((r) => r.id === id)) return res.status(404).json({ error: 'Render not found' })

  // Every derived file is named render-<id>.<suffix> or render-<id>-<suffix>.
  const own = (f) => f.startsWith(`render-${id}.`) || f.startsWith(`render-${id}-`)
  for (const dir of ['out', 'logs']) {
    const full = path.join(projDir, dir)
    if (!existsSync(full)) continue
    for (const f of readdirSync(full).filter(own)) rmSync(path.join(full, f), { force: true })
  }
  updateAve(name, (ave) => {
    ave.renders = (ave.renders ?? []).filter((r) => String(r.id) !== id)
    return ave
  })
  res.json({ ok: true })
})

// GET /api/projects/:name/renders/:id/log — tail last N lines of a render log
router.get('/renders/:id/log', (req, res) => {
  const { name, id } = req.params
  const logFile = path.join(projectPath(name), 'logs', `render-${id}.txt`)
  if (!existsSync(logFile)) return res.status(404).json({ error: 'Log not found' })
  // Melt reports progress with carriage returns, so one line of the file can be
  // thousands of "Current Frame" updates: split on those too, or the tail is a
  // single unreadable line and the error beside it never fits in the window.
  const content = readFileSync(logFile, 'utf-8').replace(/\r/g, '\n')
  const lines = content
    .split('\n')
    .filter((l) => l.trim() !== '')
    .slice(-60)
    .join('\n')
  res.json({ log: lines })
})

export default router
