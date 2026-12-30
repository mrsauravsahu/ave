import express from 'express'
import cors from 'cors'
import path from 'path'
import projectsRouter from './routes/projects.js'
import rendersRouter from './routes/renders.js'
import libraryRouter from './routes/library.js'
import clipsRouter from './routes/clips.js'
import ingestRouter from './routes/ingest.js'
import settingsRouter from './routes/settings.js'
import editorRouter from './routes/editor.js'
import wordCutsRouter from './routes/word-cuts.js'
import referenceRouter from './routes/reference.js'
import renderersRouter from './routes/renderers.js'
import accountsRouter from './routes/accounts.js'
import fontsRouter from './routes/fonts.js'
import genaiRouter from './routes/genai.js'
import textPresetsRouter from './routes/text-presets.js'
import projectChatsRouter from './routes/project-chats.js'
import chatsRouter from './routes/chats.js'
import deviceRouter from './routes/device.js'
import reelQueueRouter from './routes/reels.js'
import tracksRouter from './routes/tracks.js'
import extrasRouter from './routes/extras.js'
import { startReelQueue } from './lib/reel-jobs.js'
// clip-categories: content categories per library clip, and their background queue
import { clipCategoryRouter, libraryCategoryRouter } from './routes/categories.js'
import { startCategoryQueue } from './lib/category-jobs.js'
import { galleryCandidates, galleryRoots } from './lib/device-gallery.js'
import { sweepOrphanClips } from './lib/clip-edits.js'
import { flagInterruptedRenders, PROJECTS_DIR } from './lib/pipeline.js'
import { reportGenaiBackend } from './lib/genai-health.js'
import { galleryAvailable } from './lib/device-gallery.js'
import { httpLogger, logger } from './lib/log.js'
import { aiEnabled, requireAi } from './lib/features.js'

const log = logger('server')

// melt draws text, shapes and layers with Qt, which wants a display: without one it
// leaves them out, and with a dead one (the desktop logged out) it aborts. Offscreen
// needs neither. Every melt this server starts inherits it.
if (process.platform === 'linux') process.env.QT_QPA_PLATFORM = 'offscreen'

const app = express()
const HOST = process.env.HOST ?? '0.0.0.0'
const PORT = process.env.PORT ?? 3000
// adapter-static writes the built UI to src/ui/build (see src/ui/svelte.config.js),
// not under src/server/. Serving the wrong path meant the
// production build — and with it the manifest and service worker the PWA needs —
// was never served at all.
const UI_DIR = path.resolve(import.meta.dirname, '..', 'ui', 'build')

// Chrome counts a request from a public https page (the PWA on GitHub Pages) to
// localhost as a *private network* request, and sends a preflight asking the
// local server for permission. `cors()` answers the ordinary CORS preflight but
// not this one, and a refused preflight is an opaque "Failed to fetch" — which
// is how the on-device gallery looks like it is simply not there. Granting it is
// safe for the same reason the gallery routes are loopback-only: this says who
// may *ask*, and the routes still decide who may read.
app.use((req, res, next) => {
  if (req.headers['access-control-request-private-network']) {
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
  }
  next()
})

app.use(httpLogger)
app.use(cors())
app.use(express.json())
app.use(express.static(UI_DIR))

// AI features (work in progress): these paths live in routers that also hold, or
// sit in front of, ordinary routes, so they are guarded by path. See lib/features.js.
app.use(
  [
    '/api/projects/:name/genai',
    '/api/projects/:name/genai-jobs',
    '/api/library/clips/:clip/reels',
    '/api/library/clips/:clip/reel-skips',
    '/api/library/categories',
    '/api/library/category-backfill',
  ],
  requireAi,
)

app.use('/api/projects', projectsRouter)
app.use('/api/projects/:name', rendersRouter)
app.use('/api/projects/:name', editorRouter)
app.use('/api/projects/:name', wordCutsRouter)
app.use('/api/projects/:name', referenceRouter)
app.use('/api/projects/:name', genaiRouter)
app.use('/api/projects/:name/renderers', renderersRouter)
app.use('/api/projects/:name/tracks', tracksRouter)
app.use('/api/projects/:name/text-presets', textPresetsRouter)
app.use('/api/projects/:name/chats', requireAi, projectChatsRouter)
app.use('/api/fonts', fontsRouter)
app.use('/api/accounts', accountsRouter)
app.use('/api/chats', requireAi, chatsRouter)
app.use('/api/reel-queue', requireAi, reelQueueRouter)
app.use('/api/ingest', ingestRouter)
// The phone's own gallery, when the server runs in userland on the phone. Its
// routes answer loopback clients only — see lib/device-gallery.js.
app.use('/api/device', deviceRouter)
// Mounted before /api/library so "clips" is not swallowed by its /:sticky routes.
app.use('/api/settings', settingsRouter)
// clip-categories: ahead of the clips and library routers, whose /:clip and /:sticky would take these
app.use('/api/library/clips/:clip/category', requireAi, clipCategoryRouter)
// Ahead of /api/library, whose /:sticky routes would take "extras".
app.use('/api/library/extras', extrasRouter)
app.use('/api/library', libraryCategoryRouter)
app.use('/api/library/clips', clipsRouter)
app.use('/api/library', libraryRouter)

// Health endpoint for remote clients (e.g. GitHub Pages PWA)
// `type` says what kind of server this is, so a client can keep one of each
// connected: "on-device" runs on the phone and can see its camera roll (a file
// source); "server" is a machine that does the work (a Mac, a homelab box).
// `features.ai` tells the UI whether to show the AI features.
function health(_req, res) {
  res.json({
    app: 'ave',
    version: '0.1.0',
    type: galleryAvailable() ? 'on-device' : 'server',
    features: { ai: aiEnabled() },
  })
}
app.get('/health', health)
app.get('/api/health', health)

// Fallback: serve index.html for any non-API route (SPA behaviour)
app.get('*', (_req, res) => {
  res.sendFile(path.join(UI_DIR, 'index.html'))
})

app.listen(PORT, HOST, () => {
  const orphans = sweepOrphanClips()
  if (orphans) log.warn({ orphans }, `swept ${orphans} interrupted clip dir(s)`)
  const interrupted = flagInterruptedRenders()
  if (interrupted) log.warn({ interrupted }, `marked ${interrupted} interrupted render(s) failed`)
  log.info(
    { host: HOST, port: Number(PORT), projectsDir: PROJECTS_DIR },
    `AVE Server running at http://${HOST}:${PORT} (projects: ${PROJECTS_DIR})`,
  )
  // Say which gallery dirs resolved. Without this a mistyped or wrongly escaped
  // path is invisible: the routes answer `available: false` and the PWA simply
  // shows no On device tab, which looks like the feature is missing.
  const roots = galleryRoots()
  if (roots.length) log.info(`device gallery: ${roots.join(', ')}`)
  else
    log.info(
      `device gallery: none of these exist, so the On device tab will not appear: ${galleryCandidates().join(', ')}`,
    )
  if (!aiEnabled()) {
    log.info('AI features are off (work in progress; AVE_AI_FEATURES=1 turns them on)')
    return
  }
  // Same reason as the gallery line above: a model server that is not up is
  // invisible until a genai request has already failed. Not awaited — the probe
  // must not hold the port, and nothing here decides whether we serve.
  reportGenaiBackend().catch(() => {})
  // Ready reels after ingest: carries over queued jobs and starts the scan.
  startReelQueue()
  // clip-categories: the categoriser queue (backfill on start only with AVE_CATEGORIES_BACKFILL=1).
  startCategoryQueue()
})
