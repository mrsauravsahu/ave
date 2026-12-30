import { existsSync } from 'fs'
import path from 'path'
import { Router } from 'express'
import { projectPath } from '../lib/pipeline.js'
import { cancelTrackJob, createTrackJob, getTrackJob } from '../lib/track-jobs.js'
import { readRequest } from '../lib/track-request.js'

const router = Router({ mergeParams: true })

router.post('/', (req, res) => {
  const projDir = projectPath(req.params.name)
  if (!existsSync(projDir)) return res.status(404).json({ error: 'Project not found' })
  const request = readRequest(req.body, path.join(projDir, 'public'))
  if (request.error) return res.status(400).json({ error: request.error })
  res.status(202).json(createTrackJob(req.params.name, request))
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
