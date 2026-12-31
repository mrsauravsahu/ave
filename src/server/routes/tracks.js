import { existsSync } from 'fs'
import path from 'path'
import { Router } from 'express'
import { readCutout } from '../lib/cutout.js'
import { projectPath } from '../lib/pipeline.js'
import { selectArea } from '../lib/selection.js'
import { cancelTrackJob, createRefineJob, createTrackJob, getTrackJob } from '../lib/track-jobs.js'
import { readRequest, readSelection } from '../lib/track-request.js'

const router = Router({ mergeParams: true })

router.post('/', (req, res) => {
  const projDir = projectPath(req.params.name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const request = readRequest(req.body, path.join(projDir, 'public'))
  if (request.error) return res.status(400).json({ error: request.error })
  res.status(202).json(createTrackJob(req.params.name, request))
})

router.post('/refine', (req, res) => {
  const projDir = projectPath(req.params.name)
  const cutout = readCutout(projDir, req.body?.cutout)
  if (!cutout) return res.status(404).json({ error: 'Cutout not found' })
  if (cutout.refined) return res.status(400).json({ error: 'That outline is the finer one already' })
  if (!existsSync(path.join(projDir, 'public', cutout.source)))
    return res.status(404).json({ error: 'The footage it was tracked in is gone' })
  res.status(202).json(createRefineJob(req.params.name, cutout))
})

router.post('/select', async (req, res) => {
  const publicDir = path.join(projectPath(req.params.name), 'public')
  const step = readSelection(req.body, publicDir)
  if (step.error) return res.status(400).json({ error: step.error })
  // A tap the user moved on from is not worth finishing.
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  try {
    res.json(await selectArea(path.join(publicDir, step.source), step, { signal: abort.signal }))
  } catch (e) {
    if (!abort.signal.aborted) res.status(500).json({ error: e.message })
  }
})

router.get('/cutouts/:id', (req, res) => {
  const cutout = readCutout(projectPath(req.params.name), req.params.id)
  if (!cutout) return res.status(404).json({ error: 'Cutout not found' })
  res.json(cutout)
})

router.get('/:id', (req, res) => {
  const job = getTrackJob(req.params.name, req.params.id)
  if (!job) return res.status(404).json({ error: 'Track not found' })
  res.json(job)
})

router.delete('/:id', (req, res) => {
  if (!cancelTrackJob(req.params.name, req.params.id)) return res.status(404).json({ error: 'Track not found' })
  res.status(204).end()
})

export default router
