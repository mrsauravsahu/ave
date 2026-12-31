// "Track object" jobs: follow what was selected through the stretch and keep the
// result as a cutout. Asked afterwards, a finer job outlines that cutout again
// from its own frames. Jobs live in memory; a finished cutout is a file in the
// project, so a restart loses nothing made.

import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { lostStretches, saveCutout } from './cutout.js'
import { logger, since } from './log.js'
import { projectPath } from './pipeline.js'
import { outlineEvery } from './track-request.js'
import { reoutline, trackArea } from './tracking.js'

const log = logger('tracks')

const jobs = new Map()
// Tracking runs one at a time, since it uses every core. The finer pass can take
// many minutes, so it queues apart and tracking does not wait behind it.
const queues = { track: Promise.resolve(), refine: Promise.resolve() }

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

function enqueue(queue, project, what, work) {
  const job = { id: randomUUID(), project, state: 'queued', progress: 0, abort: new AbortController() }
  jobs.set(job.id, job)
  queues[queue] = queues[queue].then(() => run(job, what, work))
  return view(job)
}

/** Run a job's `work`, which resolves to what the finished job shows. */
async function run(job, what, work) {
  const { signal } = job.abort
  if (signal.aborted) return
  const t0 = performance.now()
  job.state = 'running'
  try {
    const options = { signal, onProgress: (p) => (job.progress = p) }
    const made = await work(projectPath(job.project), options)
    Object.assign(job, made, { state: 'done', progress: 1 })
    log.info({ project: job.project }, `${job.project}: ${what} in ${since(t0)}ms`)
  } catch (e) {
    if (signal.aborted) return
    Object.assign(job, { state: 'failed', error: e.message })
    log.error({ project: job.project, err: e.message }, `${job.project}: ${what} failed`)
  }
}

/** What a finished job shows: the cutout saved, with the boxes and outlines to draw it. */
function save(projDir, cutout) {
  const { seeds, track } = cutout
  return { cutout: saveCutout(projDir, cutout), lost: lostStretches(track), track, seeds }
}

export function createTrackJob(project, request) {
  return enqueue('track', project, `tracking ${request.source}`, async (projDir, options) => {
    const track = await trackArea(path.join(projDir, 'public', request.source), request, options)
    return save(projDir, { source: request.source, seeds: request.seeds, track })
  })
}

/**
 * Outline a saved cutout again from its own frames, as a new cutout: the one it
 * was made from stays as it is.
 */
export function createRefineJob(project, { source, seeds, track }) {
  return enqueue('refine', project, `finer outline of ${source}`, async (projDir, options) => {
    const end = track.start + track.boxes.length / track.fps
    const input = path.join(projDir, 'public', source)
    const found = await reoutline(input, { track, seeds, end, every: outlineEvery() }, options)
    const all = [...seeds, ...found].sort((a, b) => a.t - b.t)
    return save(projDir, { source, seeds: all, track, refined: true })
  })
}
