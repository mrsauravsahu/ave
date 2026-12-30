// "Track object" jobs: follow what was selected through the stretch, on a short
// one outline it again as it goes, and keep the result as a cutout. One runs at a time, since tracking uses every core. Jobs
// live in memory; a finished cutout is a file in the project, so a restart loses
// nothing made.

import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { lostStretches, saveCutout } from './cutout.js'
import { logger, since } from './log.js'
import { projectPath } from './pipeline.js'
import { outlineEvery, outlineMaxSeconds } from './track-request.js'
import { reoutline, trackArea } from './tracking.js'

const log = logger('tracks')

const jobs = new Map()
let tail = Promise.resolve()

/** What a job looks like from outside. */
const view = ({ id, state, progress, cutout, lost, track, seeds, error }) => ({
  id,
  state,
  progress,
  cutout,
  lost,
  track,
  seeds,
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

async function run(job, request) {
  const { signal } = job.abort
  if (signal.aborted) return
  const projDir = projectPath(job.project)
  const t0 = performance.now()
  job.state = 'running'
  try {
    const input = path.join(projDir, 'public', request.source)
    // Outlining frames takes far longer than tracking: most of the bar, when it happens.
    const again = request.end - request.start <= outlineMaxSeconds() + 0.02
    const share = again ? 0.1 : 1
    const track = await trackArea(input, request, { signal, onProgress: (p) => (job.progress = p * share) })
    let { seeds } = request
    if (again) {
      const found = await reoutline(
        input,
        { track, seeds, end: request.end, every: outlineEvery() },
        { signal, onProgress: (p) => (job.progress = share + p * (0.99 - share)) },
      )
      seeds = [...seeds, ...found].sort((a, b) => a.t - b.t)
    }
    const cutout = saveCutout(projDir, { source: request.source, seeds, track })
    // The boxes and outlines go back too, so the editor can show what was followed.
    Object.assign(job, { state: 'done', progress: 1, cutout, lost: lostStretches(track), track, seeds })
    log.info({ project: job.project }, `${job.project}: tracked an object in ${request.source} in ${since(t0)}ms`)
  } catch (e) {
    if (signal.aborted) return
    Object.assign(job, { state: 'failed', error: e.message })
    log.error({ project: job.project, err: e.message }, `${job.project}: tracking ${request.source} failed`)
  }
}
