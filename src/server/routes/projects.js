import { Router } from 'express'
import multer from 'multer'
import {
  readdirSync,
  existsSync,
  mkdirSync,
  cpSync,
  rmSync,
  statSync,
  renameSync,
  copyFileSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { projectPath, isRunning, runStage, getLog } from '../lib/pipeline.js'
import { prepState } from '../lib/render-prep.js'
import { moveDir, moveFile } from '../lib/move.js'
import { DEFAULT_TEMPLATE } from '../lib/constants.js'
import { importSourceToProject } from '../lib/ingest-import.js'
import { clipDirFor, masterOf, readSourceMeta, saveNameFor } from '../lib/clip-edits.js'
import { projectOrigin, readAve, updateAve } from '../lib/ave-project.js'
import { ensureRealMp4, asMp4Name } from '../lib/video.js'
import { renameChatsProject } from '../lib/chats-db.js'
import { logger } from '../lib/log.js'

const log = logger('projects')

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const LIBRARY_STICKIES_DIR = path.join(REPO_ROOT, 'library', '.stickies')
const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i
const PROJECTS_DIR = path.join(REPO_ROOT, 'projects')

const router = Router()

// Multer: store uploaded files in a temp location first, then move to project public/
const upload = multer({ dest: path.join(REPO_ROOT, '.uploads') })

/** A name that does not already exist in `dir`, by suffixing -2, -3, ... */
function freeName(dir, fileName) {
  const ext = path.extname(fileName)
  const stem = fileName.slice(0, -ext.length || undefined)
  let candidate = fileName
  let n = 2
  while (existsSync(path.join(dir, candidate))) candidate = `${stem}-${n++}${ext}`
  return candidate
}

/** Write a small source.json under __ingestion so the original filename survives renaming. */
function recordSourceMeta(projDir, publicName, originalName) {
  try {
    const id = randomUUID()
    const dir = path.join(projDir, '__ingestion', id)
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      path.join(dir, 'source.json'),
      JSON.stringify(
        {
          id,
          publicName,
          originalName,
          ingestedAt: new Date().toISOString(),
          origin: 'upload',
        },
        null,
        2,
      ) + '\n',
      'utf-8',
    )
  } catch (err) {
    log.error({ err: err.message }, `recordSourceMeta failed: ${err.message}`)
  }
}

/** Keep a public-filename -> original-name map in ave.json for the agent / UI. */
function rememberOriginalName(name, publicName, originalName) {
  if (!originalName || originalName === publicName) return
  try {
    updateAve(name, (ave) => {
      if (!ave.sourceNames) ave.sourceNames = {}
      ave.sourceNames[publicName] = originalName
      return ave
    })
  } catch (err) {
    log.error({ err: err.message }, `rememberOriginalName failed: ${err.message}`)
  }
}

// GET /api/projects
router.get('/', (_req, res) => {
  if (!existsSync(PROJECTS_DIR)) return res.json([])

  const projects = readdirSync(PROJECTS_DIR)
    .filter((name) => statSync(path.join(PROJECTS_DIR, name)).isDirectory())
    .map((name) => {
      const projDir = path.join(PROJECTS_DIR, name)
      const publicDir = path.join(projDir, 'public')
      // inputOrder in ave.json is the "has been configured" marker now that
      // config.json is gone; readAve folds an old project in on this first pass.
      let ave = {}
      try {
        ave = readAve(name)
      } catch {}
      // Rendered: a melt render finished (its record in ave.json, or an older
      // out/render-*.mp4). Remotion's out/Video.mp4 is no longer made.
      const outDir = path.join(projDir, 'out')
      const hasOutput =
        (ave.renders ?? []).some((r) => r.status === 'completed') ||
        (existsSync(outDir) && readdirSync(outDir).some((f) => /^render-\d+\.mp4$/.test(f)))
      const videoFiles = existsSync(publicDir)
        ? readdirSync(publicDir).filter((f) => /\.(mp4|mov|avi|mkv|webm)$/i.test(f))
        : []
      const hasConfig = (ave.inputOrder ?? []).length > 0
      const status = hasOutput
        ? 'rendered'
        : hasConfig
          ? 'configured'
          : videoFiles.length > 0
            ? 'uploaded'
            : existsSync(publicDir)
              ? 'empty'
              : 'created'
      const published = ave.settings?.published === true
      // A few names are enough for the stacked-card thumbnails in the list.
      return {
        name,
        status,
        busy: isRunning(name) || !!prepState(name),
        published,
        origin: projectOrigin(name, ave),
        videos: videoFiles.slice(0, 4),
        videoCount: videoFiles.length,
      }
    })
    .sort((a, b) => b.name.localeCompare(a.name))

  res.json(projects)
})

// The templates a project starts from, the first being the default: a project
// is long form (16:9) unless it is made as a reel. Each reuses the files of a
// template in .assets/templates, so there is no copy of it to drift, and sets
// the project's ratio once it is created. Reels keep the whole picture in the
// vertical frame (16:9 or 4:3 in 9:16), as ready reels do.
const PROJECT_TEMPLATES = [
  { name: 'youtube-16-9', label: '16:9 YouTube video', base: DEFAULT_TEMPLATE, aspect: '16:9' },
  { name: 'reel', label: 'Reel', base: DEFAULT_TEMPLATE, aspect: '9:16' },
  { name: 'reels-shorts-16-9', label: '16:9 Reel', base: DEFAULT_TEMPLATE, aspect: '16:9-in-9:16' },
  { name: 'reels-shorts-4-3', label: '4:3 Reel', base: DEFAULT_TEMPLATE, aspect: '4:3-in-9:16' },
]
export const DEFAULT_PROJECT_TEMPLATE = PROJECT_TEMPLATES[0].name

// GET /api/projects/templates — the templates to choose from
router.get('/templates', (_req, res) => {
  res.json(PROJECT_TEMPLATES.map(({ name, label, aspect }) => ({ name, label, aspect })))
})

/**
 * Create a project's folder from a template, then apply what the template and
 * the caller chose. Resolves with the task's exit code. A name not in
 * PROJECT_TEMPLATES is a folder in .assets/templates, used as it is.
 */
export function startProject(projectName, template = DEFAULT_PROJECT_TEMPLATE, defaultFont = '', origin = 'human') {
  const chosen = PROJECT_TEMPLATES.find((t) => t.name === template)
  return runStage({ projectName, task: 'project', inputFiles: [], template: chosen?.base ?? template }).then((code) => {
    if (!code) {
      updateAve(projectName, (ave) => {
        ave.settings.origin = origin
        if (chosen) ave.settings.aspectRatio = chosen.aspect
        if (defaultFont) ave.defaultFont = defaultFont
        return ave
      })
    }
    return code
  })
}

// POST /api/projects — create project dir and kick off bootstrap async
// Body: { name, template?, defaultFont? }
router.post('/', (req, res) => {
  const { name } = req.body
  const template = req.body.template ?? DEFAULT_PROJECT_TEMPLATE
  const defaultFont = typeof req.body.defaultFont === 'string' ? req.body.defaultFont.trim() : ''

  if (!name) return res.status(400).json({ error: 'name is required' })

  if (!/^[a-z0-9-_]+$/i.test(name)) {
    return res.status(400).json({ error: 'name may only contain letters, numbers, hyphens, underscores' })
  }

  const date = new Date().toISOString().slice(0, 10)
  const projectName = `${date}-${name}`
  const projDir = projectPath(projectName)

  if (existsSync(projDir)) {
    return res.status(409).json({ error: `Project already exists: ${projectName}` })
  }

  // Fire-and-forget — client navigates to detail and polls /status
  startProject(projectName, template, defaultFont).catch(() => {})

  res.status(201).json({ name: projectName })
})

// PATCH /api/projects/:name — { name } renames the project folder. The caller
// sends the whole new name (date, account and title), so the account segment,
// which only the UI knows how to read, stays its business. The date must not
// change. Refused while anything runs for the project, as a reel rename is.
router.patch('/:name', async (req, res) => {
  const from = req.params.name
  const to = String(req.body?.name ?? '').trim()
  if (!/^[a-z0-9-_]+$/i.test(from) || !existsSync(projectPath(from))) {
    return res.status(404).json({ error: `No such project: ${from}` })
  }
  if (!/^[a-z0-9-_]+$/i.test(to)) {
    return res.status(400).json({ error: 'name may only contain letters, numbers, hyphens, underscores' })
  }
  const date = (n) => /^\d{4}-\d{2}-\d{2}-/.exec(n)?.[0] ?? ''
  if (date(from) !== date(to)) return res.status(400).json({ error: 'the date at the start of the name cannot change' })
  if (to === from) return res.json({ name: to })
  if (existsSync(projectPath(to))) return res.status(409).json({ error: `Project already exists: ${to}` })
  if (isRunning(from) || prepState(from))
    return res.status(409).json({ error: 'The project is busy; try again when it finishes' })
  try {
    renameSync(projectPath(from), projectPath(to))
  } catch (err) {
    return res.status(500).json({ error: `Could not rename: ${err.message}` })
  }
  // The chats name their project; a failure to move them is a warning, not a
  // failed rename, since the folder has already moved.
  await renameChatsProject(from, to).catch((err) =>
    log.warn({ err: err.message }, `chats not moved to ${to}: ${err.message}`),
  )
  log.info({ from, to }, `project renamed ${from} -> ${to}`)
  res.json({ name: to })
})

// POST /api/projects/:name/inputs — add a video file to the project's public/
// Accepts:
//   multipart/form-data  with field "video"                (browser upload)
//   application/json  { source: "<inbox filename>" }       (resolved server-side)
//   application/json  { source: { sticky } }               (a whole sticky)
//   application/json  { source: { library, segments } }    (an ingested source;
//     `segments` is "all" or an array of indexes into its segments.json)
router.post('/:name/inputs', upload.single('video'), async (req, res) => {
  const { name } = req.params

  const projDir = projectPath(name)
  if (!existsSync(projDir)) {
    return res.status(404).json({ error: 'Project not found' })
  }

  const publicDir = path.join(projDir, 'public')
  mkdirSync(publicDir, { recursive: true })

  let destFilename, destPath, imported
  // Set by the sticky branch, which brings in several files at once instead of one.
  let stickyFilenames

  if (req.file) {
    // multipart upload
    // WebM uploads are renamed to .mp4 but stay in a WebM container. Transcode
    // them to real H.264/AAC MP4 before filing, so playback and melt work.
    let srcPath = req.file.path
    try {
      srcPath = await ensureRealMp4(srcPath)
    } catch (err) {
      return res.status(500).json({ error: `Transcode failed: ${err.message}` })
    }
    destFilename = asMp4Name(req.file.originalname)
    destPath = path.join(publicDir, destFilename)
    try {
      moveFile(srcPath, destPath)
    } catch (err) {
      return res.status(500).json({ error: err.message })
    }
    recordSourceMeta(projDir, destFilename, req.file.originalname)
    rememberOriginalName(name, destFilename, req.file.originalname)
  } else if (req.body?.source?.sticky) {
    // sticky → project: move all videos from the sticky dir into project public/
    const stickyDir = path.join(LIBRARY_STICKIES_DIR, req.body.source.sticky)
    if (!existsSync(stickyDir)) {
      return res.status(404).json({ error: `Sticky not found: ${req.body.source.sticky}` })
    }
    const videoFiles = readdirSync(stickyDir).filter((f) => VIDEO_RE.test(f))
    const moved = []
    for (const f of videoFiles) {
      const src = path.join(stickyDir, f)
      const dest = path.join(publicDir, f)
      try {
        moveFile(src, dest)
      } catch {}
      moved.push(f)
    }

    // The idea has become the project: its provenance goes into ave.json's
    // settings, and the sticky's meta.json is consumed so no empty sticky is
    // left behind in the library. `__ingestion/` is provenance that came in with
    // the clips, so it does not count as something still to file.
    const remaining = readdirSync(stickyDir).filter((f) => f !== 'meta.json' && f !== '__ingestion')
    if (remaining.length === 0) {
      const metaPath = path.join(stickyDir, 'meta.json')
      let title = null
      try {
        title = JSON.parse(readFileSync(metaPath, 'utf8')).title ?? null
      } catch {}
      updateAve(name, (ave) => {
        ave.settings.source = { type: 'sticky', name: req.body.source.sticky, title }
        return ave
      })
      try {
        unlinkSync(metaPath)
      } catch {}
      try {
        rmdirSync(stickyDir)
      } catch {}
    }

    stickyFilenames = moved
  } else if (req.body?.source?.library) {
    // ingested source → project. The master MOVES out of the ingestion library
    // (projects are the long-term storage) and its kept segments become editor
    // clips over that one file — no re-cut, so the boundaries stay adjustable.
    try {
      imported = importSourceToProject(req.body.source.library, name, {
        segments: req.body.source.segments ?? 'all',
      })
    } catch (err) {
      return res.status(err.status ?? 500).json({ error: err.message })
    }
    destFilename = imported.input
  } else if (typeof req.body?.source === 'string') {
    // A clip from the pool — move its media into project public/ under the name it
    // arrived with, and take its sidecar along. The clip looks like every other
    // one: a dir named by a uuid, so resolve it first and use the recorded name.
    const clipDir = clipDirFor(req.body.source)
    const media = clipDir ? masterOf(clipDir) : null
    if (!media) {
      return res.status(404).json({ error: `Clip not found: ${req.body.source}` })
    }
    // Named for the file it arrived under, with the extension the bytes have.
    destFilename = asMp4Name(freeName(publicDir, saveNameFor(clipDir) ?? path.basename(media)))
    destPath = path.join(publicDir, destFilename)
    try {
      moveFile(await ensureRealMp4(media), destPath)
    } catch (err) {
      return res.status(500).json({ error: err.message })
    }

    // The sidecar is a fixed name inside the clip dir, so it travels by position
    // rather than by a name that has to be guessed from the file it belongs to.
    if (existsSync(path.join(clipDir, 'master.srt'))) {
      const srtName = `${destFilename.replace(/\.[^.]+$/, '')}.srt`
      try {
        moveFile(path.join(clipDir, 'master.srt'), path.join(publicDir, srtName))
      } catch {}
    }

    // Whatever the clip carried besides its media is provenance the project may
    // want; it follows into __ingestion/<id>/ rather than being deleted with the
    // dir. The dir itself goes, because the project owns the media now.
    const rest = readdirSync(clipDir)
    if (rest.length) {
      const destIngest = path.join(projDir, '__ingestion', path.basename(clipDir))
      try {
        moveDir(clipDir, destIngest)
      } catch (err) {
        log.error({ err: err.message }, `could not move clip provenance: ${err.message}`)
      }
    }
  } else {
    return res.status(400).json({ error: 'video file or source is required' })
  }

  // Record the new file(s) in ave.json's inputOrder, the render order the UI
  // shows. The config stage no longer needs to run just to hold this.
  try {
    updateAve(name, (ave) => {
      const order = ave.inputOrder ?? []
      for (const f of stickyFilenames ?? [destFilename]) {
        if (!order.includes(f)) order.push(f)
      }
      ave.inputOrder = order
      return ave
    })
  } catch (e) {
    log.error({ err: e.message }, `upload: failed to update inputOrder: ${e.message}`)
  }

  if (stickyFilenames) {
    return res.status(200).json({ filenames: stickyFilenames })
  }
  res.status(201).json({ filename: destFilename, ...(imported ?? {}) })
})

export default router
