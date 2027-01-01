import { Router } from 'express'
import multer from 'multer'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'fs'
import path from 'path'
import {
  ACTIONS,
  CLIPS_DIR,
  clipDirFor,
  clipPath,
  getJob,
  isClipBusy,
  listClipDirs,
  listJobs,
  masterOf,
  newId,
  dropDuration,
  readSourceMeta,
  durationOf,
  rotationOf,
  saveNameFor,
  setClipRotation,
  startEdit,
} from '../lib/clip-edits.js'
import { inboxMaster, listInbox, pairState } from '../lib/ingest.js'
import { sortClips } from '../lib/clip-sort.js'
import { sendPoster } from '../lib/posters.js'
import {
  clipsMissingSubtitles,
  enqueueSubtitles,
  hasSubtitles,
  srtPathFor,
  subtitleState,
  trackExternal,
  writeSrtFromTranscript,
} from '../lib/clip-subtitles.js'
import { getSettings } from '../lib/settings.js'
import { startRun } from '../lib/runner.js'
import { categoriseAfterIngest } from '../lib/category-jobs.js'
import { isWebmContainer, transcodeToMp4 } from '../lib/video.js'
import { moveDir, moveFile } from '../lib/move.js'
import { logger } from '../lib/log.js'
import { cancelReels, enqueueReels, listReelJobs, rerenderReels, skipReels } from '../lib/reel-jobs.js'
// clip-categories: what is in the picture, for the tile chip and the category filter
import { categorySummary, matchesCategory } from '../lib/clip-categories.js'

const log = logger('clips')

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const TRASH_DIR = path.join(REPO_ROOT, 'library', 'trash')

/**
 * SRT to WebVTT. The formats differ in exactly two ways that matter here: VTT
 * needs the WEBVTT header, and its timestamps separate milliseconds with a dot
 * where SRT uses a comma. Cue numbers are legal in both, so they are left be.
 */
function srtToVtt(srt) {
  const body = srt.replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
  return `WEBVTT\n\n${body.trimStart()}`
}

const router = Router()
const upload = multer({ dest: path.join(REPO_ROOT, '.uploads') })

// Clips are the upload-first pool: everything you have uploaded, plus everything
// ingest has promoted and every quick action run against them. A clip is a dir
// named by its uuid, so `name` is that id and `originalName` is the file it
// arrived as. They stay separate on purpose: two clips can carry the same file
// name, and neither the pool nor a URL may key off one.
/**
 * One clip as the UI sees it. `rotation` costs an ffprobe, so it is only read
 * where a page actually shows it (the clip's own view) and never for a whole
 * grid of tiles.
 */
function describe(dir, { withRotation = false } = {}) {
  const id = path.basename(dir)
  const meta = readSourceMeta(dir)
  const master = masterOf(dir) ?? path.join(dir, 'master.mp4')
  const st = statSync(master)
  const files = readdirSync(dir)
  return {
    name: id,
    originalName: meta?.originalName ?? null,
    size: st.size,
    // Seconds, for the length badge on a tile; null when unreadable.
    duration: durationOf(dir, master),
    createdAt: statSync(dir).birthtime.toISOString(),
    modifiedAt: st.mtime.toISOString(),
    // The media's own sidecar, kept inside the dir as `master.srt`.
    sidecarExt: files.includes('master.srt') ? 'SRT' : null,
    // A quick action's output is a clip of its own, so what makes one "edited" is
    // where it came from rather than what its name looks like.
    edited: meta?.origin === 'action',
    // The name to save or share it as: the original file name with the extension
    // the media actually has, which an `extract-audio` output changes.
    saveName: saveNameFor(dir),
    // Audio-only clips (an `extract-audio` output) have no frame to show. This is
    // the server's answer, not a guess from the name, because the name is a uuid.
    audio: /\.(mp3|m4a|wav|aac)$/i.test(master),
    // True for a clip that came through the ingest stage: it carries the moments,
    // speech verdict and stage history that /ingest/<id> reads.
    ingested: files.includes('segments.json'),
    // The trail of actions that produced it, oldest first. Empty for footage that
    // came off a card.
    chain: meta?.chain ?? [],
    derivedFrom: meta?.derivedFrom ?? null,
    busy: isClipBusy(id),
    // Degrees the picture is turned by, from the display matrix the media
    // carries. The clip's own page shows it and turns from there.
    rotation: withRotation && !/\.(mp3|m4a|wav|aac)$/i.test(master) ? rotationOf(master) : 0,
    // Whether a turn has a proxy to carry with it, so the confirmation can say so.
    hasProxy: files.includes('proxy.mp4'),
    // "ready" | "queued" | "running" | "none". Separate from sidecarExt because
    // a clip can carry some other sidecar and still have no transcript.
    subtitles: subtitleState(id),
    // clip-categories: { primary, secondary, description } or null (lib/clip-categories.js)
    category: categorySummary(dir),
  }
}

/**
 * Footage waiting in the ingestion drop, in the shape of a clip. It has no uuid
 * until it is ingested, so `name` is the file stem: what the ingest stage takes,
 * and what still finds the clip once it is in the pool (clipDirFor).
 */
function describeDrop(pair) {
  return {
    name: pair.id,
    originalName: pair.master,
    size: pair.masterSize,
    duration: dropDuration(pair),
    createdAt: pair.modifiedAt,
    modifiedAt: pair.modifiedAt,
    sidecarExt: null,
    edited: false,
    saveName: pair.master,
    audio: false,
    ingested: false,
    // Not in the pool yet: it can be watched and ingested, nothing else.
    dropped: true,
    copying: pair.copying,
    chain: [],
    derivedFrom: null,
    busy: false,
    rotation: 0,
    hasProxy: false,
    subtitles: 'none',
    category: null,
  }
}

/** A clip's media, in the pool or still in the drop. */
function mediaPath(key) {
  const inPool = clipPath(key)
  if (inPool) return inPool
  const pair = pairState(key)
  return pair ? inboxMaster(pair) : null
}

// GET /api/library/clips — the pool and what waits in the ingestion drop, newest first unless ?sort and ?order say otherwise
router.get('/', (req, res) => {
  const offset = Math.max(0, parseInt(req.query.offset) || 0)
  const limit = Math.max(1, Math.min(200, parseInt(req.query.limit) || 50))
  const filter = req.query.filter // 'edited' | 'original' | undefined
  // Search the whole pool, not just the loaded page, so a match found on page 6
  // still surfaces from the first request. Both names are searchable: the uuid
  // when you have it from a link, the original file name when you do not.
  const q = String(req.query.q ?? '')
    .trim()
    .toLowerCase()

  // A dropped file whose clip is already in the pool would be the same clip twice.
  const drops = listInbox().filter((p) => !p.alreadyIngested)
  const all = [...listClipDirs().map((dir) => describe(dir)), ...drops.map(describeDrop)]
    .filter((c) => (filter === 'edited' ? c.edited : filter === 'original' ? !c.edited : true))
    .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.originalName ?? '').toLowerCase().includes(q))
    // clip-categories: ?category=<name> (primary or secondary), or "none"
    .filter((c) => matchesCategory(c.category, String(req.query.category ?? '')))

  // Sorted before paging, so the order holds across the whole pool.
  sortClips(all, req.query)

  res.json({ files: all.slice(offset, offset + limit), total: all.length })
})

// POST /api/library/clips — upload straight into the pool, no sticky created
router.post('/', upload.array('videos', 20), async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'at least one video file is required' })
  if (!existsSync(CLIPS_DIR)) mkdirSync(CLIPS_DIR, { recursive: true })

  let timestamps = []
  try {
    timestamps = JSON.parse(req.body?.timestamps || '[]')
  } catch {}

  const uploaded = []
  const failed = []
  for (let i = 0; i < req.files.length; i++) {
    const file = req.files[i]
    // One dir per clip, named by a fresh uuid. No name-clash dance to do: two
    // uploads of `DJI_0001.MP4` are two clips with the same originalName, which
    // is exactly what having an id is for.
    const id = newId()
    const dir = path.join(CLIPS_DIR, id)
    try {
      mkdirSync(dir, { recursive: true })
      // Keep the original upload in the clip dir. If it is a WebM/Matroska
      // container, transcode it to master.mp4 for playback and downstream use;
      // otherwise just normalize the name to master.mp4.
      const originalDest = path.join(dir, path.basename(file.originalname))
      // multer's dir is in the checkout, the clip pool is under AVE_MEDIA, and on
      // the phone those are different mounts — so this move has to survive EXDEV.
      moveFile(file.path, originalDest)
      if (isWebmContainer(originalDest)) {
        await transcodeToMp4(originalDest, path.join(dir, 'master.mp4'))
      } else {
        moveFile(originalDest, path.join(dir, 'master.mp4'))
      }
      writeFileSync(
        path.join(dir, 'source.json'),
        JSON.stringify(
          {
            id,
            originalName: path.basename(file.originalname),
            sidecarName: null,
            ingestedAt: new Date().toISOString(),
            origin: 'upload',
          },
          null,
          2,
        ),
        'utf-8',
      )
      // Preserve the phone's capture time so the pool sorts the way the camera roll does.
      const ms = Number(timestamps[i])
      if (ms && !isNaN(ms)) utimesSync(path.join(dir, 'master.mp4'), ms / 1000, ms / 1000)
      uploaded.push(id)
    } catch (err) {
      log.error({ file: file.originalname, err: err.message }, `failed to convert ${file.originalname}: ${err.message}`)
      failed.push(file.originalname)
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {}
    }
  }

  // Transcribe what just landed, unless the operator turned that off. Queued
  // rather than awaited: the upload should return as soon as the bytes are
  // filed, and whisper takes far longer than the copy did.
  if (getSettings().autoSubtitleClips) {
    for (const id of uploaded) enqueueSubtitles(id)
  }

  res.status(201).json({ clips: uploaded.map((id) => describe(clipDirFor(id))), failed })
})

// POST /api/library/clips/subtitles/backfill — transcribe everything missing one
router.post('/subtitles/backfill', (_req, res) => {
  const queued = clipsMissingSubtitles().filter((c) => enqueueSubtitles(c))
  res.status(202).json({ queued, count: queued.length })
})

// GET /api/library/clips/:clip — one clip's metadata. `:clip` is the uuid; the
// original file name resolves too, so a URL handed round before the id was
// printed anywhere still finds the clip.
router.get('/:clip', (req, res) => {
  const dir = clipDirFor(path.basename(req.params.clip))
  if (!dir) {
    const pair = pairState(req.params.clip)
    if (pair) return res.json(describeDrop(pair))
    return res.status(404).json({ error: 'Clip not found' })
  }
  res.json(describe(dir, { withRotation: true }))
})

// DELETE /api/library/clips/:clip — discard a clip and everything it carries.
// A clip is a dir, so this is the whole dir: the media, its sidecar, its
// quick-action outputs and its source.json.
router.delete('/:clip', (req, res) => {
  const dir = clipDirFor(path.basename(req.params.clip))
  if (!dir) return res.status(404).json({ error: 'Clip not found' })
  const id = path.basename(dir)
  if (isClipBusy(id)) return res.status(409).json({ error: 'An edit is running for this clip' })
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
  res.json({ ok: true })
})

// POST /api/library/clips/:clip/trash — move a clip out of the pool
// A sibling trash/ dir, so this is recoverable in Finder rather than a delete.
// The whole dir goes, sidecar and source.json included: an orphaned sidecar in
// the pool is worse than a slightly untidy trash.
router.post('/:clip/trash', (req, res) => {
  const dir = clipDirFor(path.basename(req.params.clip))
  if (!dir) return res.status(404).json({ error: 'Clip not found' })
  const id = path.basename(dir)
  if (isClipBusy(id)) return res.status(409).json({ error: 'An edit is running for this clip' })

  if (!existsSync(TRASH_DIR)) mkdirSync(TRASH_DIR, { recursive: true })

  // Never overwrite something already in the trash.
  const free = (fileName) => {
    const ext = path.extname(fileName)
    const stem = fileName.slice(0, -ext.length || undefined)
    let candidate = fileName
    let n = 2
    while (existsSync(path.join(TRASH_DIR, candidate))) candidate = `${stem}-${n++}${ext}`
    return candidate
  }

  try {
    const dest = path.join(TRASH_DIR, free(id))
    moveDir(dir, dest)
    res.json({ ok: true, moved: [path.basename(dest)] })
  } catch (err) {
    return res.status(500).json({ error: err.message })
  }
})

// GET /api/library/clips/:clip/content — stream the media itself
router.get('/:clip/content', (req, res) => {
  const filePath = mediaPath(req.params.clip)
  if (!filePath) return res.status(404).json({ error: 'Clip not found' })
  res.sendFile(filePath)
})

// GET /api/library/clips/:clip/poster — cached first frame, so grids load stills
router.get('/:clip/poster', (req, res) => {
  const filePath = mediaPath(req.params.clip)
  if (!filePath) return res.status(404).json({ error: 'Clip not found' })
  sendPoster(res, filePath)
})

// PUT /api/library/clips/:clip/rotation — turn the clip in place, { degrees }
// absolute (0, 90, 180, 270 counter-clockwise). Unlike the quick actions this
// writes to the clip itself: a turn is a remux of the display matrix, so it
// costs no quality and undoes by turning back. The proxy is turned with it.
router.put('/:clip/rotation', (req, res) => {
  const id = path.basename(req.params.clip)
  const dir = clipDirFor(id)
  if (!dir) return res.status(404).json({ error: 'Clip not found' })
  if (isClipBusy(id)) return res.status(409).json({ error: 'An edit is already running for this clip' })
  const degrees = Number(req.body?.degrees)
  if (!Number.isFinite(degrees) || degrees % 90 !== 0) {
    return res.status(400).json({ error: 'degrees must be a multiple of 90' })
  }
  try {
    res.json({ rotation: setClipRotation(dir, degrees) })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/library/clips/:clip/content/download — same bytes, as an attachment.
// Named for the file it arrived as, not for `master.mp4`.
router.get('/:clip/content/download', (req, res) => {
  const dir = clipDirFor(path.basename(req.params.clip))
  if (!dir) {
    const pair = pairState(req.params.clip)
    if (pair) return res.download(inboxMaster(pair), pair.master)
    return res.status(404).json({ error: 'Clip not found' })
  }
  // Named for the file it arrived as, with the extension it actually has.
  res.download(clipPath(dir), saveNameFor(dir) ?? 'master.mp4')
})

// POST /api/library/clips/:clip/subtitles — transcribe one clip to a sidecar SRT
// `force` re-runs one that already has an SRT.
router.post('/:clip/subtitles', (req, res) => {
  const clip = path.basename(req.params.clip)
  if (!clipPath(clip)) return res.status(404).json({ error: 'no such clip' })
  const force = req.body?.force === true
  // `moments`: also build the clip's moment index (the ingest stage, run in place:
  // proxy, audio, transcript, segments, moments), after the captions. Only for a
  // video that has not been through it. The stage leaves the master alone.
  const dir = clipDirFor(clip)
  const wantMoments =
    req.body?.moments === true &&
    dir &&
    existsSync(path.join(dir, 'master.mp4')) &&
    !existsSync(path.join(dir, 'segments.json')) &&
    !/\.(mp3|m4a|wav|aac)$/i.test(masterOf(dir) ?? '')
  if (wantMoments) {
    // The ingest stage transcribes with whisper.cpp on Metal (a 24 minute ride in
    // about a minute), where the captions queue's PyTorch whisper runs on the CPU
    // and took an hour over 7 minutes. So a clip that needs moments goes through
    // ingest, and its captions are written from that transcript.
    const { run, started } = startRun('ingest', clip)
    if (started) {
      categoriseAfterIngest(run)
      trackExternal(clip, run.promise)
      run.promise
        .then(() => {
          if (!hasSubtitles(clip) || force) writeSrtFromTranscript(clip)
        })
        .catch(() => {})
    }
    return res.status(202).json({ queued: true, state: subtitleState(clip), moments: true })
  }
  if (hasSubtitles(clip) && !force) {
    return res.status(200).json({ queued: false, state: 'ready', reason: 'already has subtitles' })
  }
  const queued = enqueueSubtitles(clip, { force })
  res.status(queued ? 202 : 200).json({ queued, state: subtitleState(clip) })
})

// GET /api/library/clips/:clip/subtitles — the sidecar SRT itself, as plain text
router.get('/:clip/subtitles', (req, res) => {
  const srt = srtPathFor(path.basename(req.params.clip))
  if (!srt || !existsSync(srt)) return res.status(404).json({ error: 'no subtitles for this clip' })
  res.type('text/plain; charset=utf-8').send(readFileSync(srt, 'utf-8'))
})

// GET /api/library/clips/:clip/subtitles.vtt — the same transcript as WebVTT
// A <track> element will not load SRT; WebVTT is the only caption format the
// browsers accept, and it is SRT with a header and dots for the milliseconds.
router.get('/:clip/subtitles.vtt', (req, res) => {
  const srt = srtPathFor(path.basename(req.params.clip))
  if (!srt || !existsSync(srt)) return res.status(404).json({ error: 'no subtitles for this clip' })
  res.type('text/vtt; charset=utf-8').send(srtToVtt(readFileSync(srt, 'utf-8')))
})

// GET /api/library/clips/:clip/edits — quick actions run against this clip
router.get('/:clip/edits', (req, res) => {
  res.json(listJobs(path.basename(req.params.clip)))
})

// POST /api/library/clips/:clip/edits — run one quick action, projectless
router.post('/:clip/edits', (req, res) => {
  const clip = path.basename(req.params.clip)
  const { action, params } = req.body ?? {}
  if (!action) return res.status(400).json({ error: `action is required (one of ${ACTIONS.join(', ')})` })

  try {
    const job = startEdit({ clip, action, params: params ?? {} })
    res.status(202).json(job)
  } catch (err) {
    const status =
      err.message === 'Clip not found' ? 404 : err.message.startsWith('An edit is already running') ? 409 : 400
    res.status(status).json({ error: err.message })
  }
})

// GET /api/library/clips/:clip/edits/:id — poll one action
router.get('/:clip/edits/:id', (req, res) => {
  const job = getJob(req.params.id)
  if (!job || job.clip !== path.basename(req.params.clip)) {
    return res.status(404).json({ error: 'Edit not found' })
  }
  res.json(job)
})

// GET /api/library/clips/:clip/reels — reel jobs for this clip, newest first:
// step, timings, the edits made and each render's size and length.
router.get('/:clip/reels', (req, res) => {
  const jobs = listReelJobs(path.basename(req.params.clip))
  if (!jobs) return res.status(404).json({ error: 'Clip not found' })
  res.json({ jobs })
})

// POST /api/library/clips/:clip/reels — { account?, count?, seconds?, quality? }
// Make (or regenerate) ready-to-post 9:16 reels from this ingested clip: queued
// on the background reel queue, saved as edits in a project of their own,
// rendered with melt. Works with the automatic switch off. A finished run
// replaces the clip's earlier reels.
router.post('/:clip/reels', (req, res) => {
  try {
    res.status(202).json(enqueueReels(path.basename(req.params.clip), { ...(req.body ?? {}), trigger: 'manual' }))
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message })
  }
})

// POST /api/library/clips/:clip/reels/rerender — { style?, quality?, edits?, restyle? }:
// render the reels (all, or `edits`), same cuts (no picking, no cutting); in the
// run's text style unless `restyle: false` (render them exactly as saved).
router.post('/:clip/reels/rerender', (req, res) => {
  try {
    res.status(202).json(rerenderReels(path.basename(req.params.clip), req.body ?? {}))
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message })
  }
})

// DELETE /api/library/clips/:clip/reels/:id — cancel a queued or running reel
// job: its children are killed and what it made so far is removed.
router.delete('/:clip/reels/:id', (req, res) => {
  const job = cancelReels(path.basename(req.params.clip), String(req.params.id))
  if (!job) return res.status(404).json({ error: 'No such queued or running reel job' })
  res.json(job)
})

// POST /api/library/clips/:clip/reel-skips — no reels for this clip: a queued
// job is cancelled and the automatic step leaves the clip alone from now on.
router.post('/:clip/reel-skips', (req, res) => {
  try {
    res.status(201).json(skipReels(path.basename(req.params.clip), { reason: 'skipped by the owner' }))
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message })
  }
})

export default router
