// "Blur this area" jobs: track the drawn box, then bake the blurred copy. One runs
// at a time, since both halves use every core. Jobs live in memory; a finished
// copy is a file in public/ like any other video, so a restart loses nothing made.

import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { readAve, updateAve } from './ave-project.js'
import { logger, since } from './log.js'
import { projectPath } from './pipeline.js'
import { startProxy } from './source-proxies.js'
import { copyName, VIDEO_RE } from './track-request.js'
import { blurTrack, lostStretches } from './tracked-blur.js'
import { trackArea } from './tracking.js'

const log = logger('tracks')

const jobs = new Map()
let tail = Promise.resolve()

/** What a job looks like from outside. */
const view = ({ id, state, progress, file, lost, track, error }) => ({
  id,
  state,
  progress,
  file,
  lost,
  track,
  error,
})

export function getTrackJob(project, id) {
  const job = jobs.get(id)
  return job?.project === project ? view(job) : null
}

export function cancelTrackJob(project, id) {
  const job = jobs.get(id)
  if (job?.project !== project) return false
  job.abort.abort()
  jobs.delete(id)
  return true
}

export function createTrackJob(project, request) {
  const job = { id: randomUUID(), project, state: 'queued', progress: 0, abort: new AbortController() }
  jobs.set(job.id, job)
  tail = tail.then(() => run(job, request))
  return view(job)
}

/** The copy keeps its source's transcript and crop, so captions and framing carry over. */
function carryOver(project, from, to) {
  const publicDir = path.join(projectPath(project), 'public')
  const stem = (f) => path.join(publicDir, f.replace(VIDEO_RE, ''))
  for (const ext of ['.srt', '.subtitle.srt']) {
    if (existsSync(`${stem(from)}${ext}`)) copyFileSync(`${stem(from)}${ext}`, `${stem(to)}${ext}`)
  }
  const crop = readAve(project).sourceCrops?.[from]
  if (crop)
    updateAve(project, (ave) => {
      ave.sourceCrops = { ...ave.sourceCrops, [to]: crop }
      return ave
    })
}

async function run(job, request) {
  const { signal } = job.abort
  if (signal.aborted) return
  const projDir = projectPath(job.project)
  const input = path.join(projDir, 'public', request.source)
  const part = path.join(projDir, '.ave', 'tracked', `.part-${job.id}.mp4`)
  const t0 = performance.now()
  job.state = 'running'
  try {
    // Tracking is the first half of the bar, baking the second.
    const track = await trackArea(input, request, {
      signal,
      onProgress: (p) => (job.progress = p / 2),
    })
    const file = copyName(request, statSync(input).mtimeMs)
    mkdirSync(path.dirname(part), { recursive: true })
    await blurTrack(input, part, track, request, {
      signal,
      onProgress: (p) => (job.progress = 0.5 + p / 2),
    })
    renameSync(part, path.join(projDir, 'public', file))
    carryOver(job.project, request.source, file)
    // The copy is H.264 at the source's depth, which a phone may not play: the editor previews its proxy.
    startProxy(job.project, file)
    // The boxes go back too, so the editor can draw what was followed over the copy.
    Object.assign(job, { state: 'done', progress: 1, file, lost: lostStretches(track), track })
    log.info({ project: job.project }, `${job.project}: blurred ${request.source} into ${file} in ${since(t0)}ms`)
  } catch (e) {
    rmSync(part, { force: true })
    if (signal.aborted) return
    Object.assign(job, { state: 'failed', error: e.message })
    log.error({ project: job.project, err: e.message }, `${job.project}: tracking ${request.source} failed`)
  }
}
