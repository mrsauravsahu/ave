import { Router } from 'express'
import { statSync } from 'fs'
import path from 'path'

import {
  galleryAvailable,
  galleryRoots,
  isLoopback,
  listDeviceClips,
  resolveDeviceClip,
} from '../lib/device-gallery.js'
import { markDeleted, restoreDeleted } from '../lib/device-deleted.js'
import { sendPoster } from '../lib/posters.js'
import { sortClips } from '../lib/clip-sort.js'

const router = Router()

// Every route below reads the device's camera roll, so all but the probe are
// loopback-only: the client has to be a browser on the same device. See
// lib/device-gallery.js for why, and for why nothing here writes.
function sameDeviceOnly(req, res, next) {
  if (!isLoopback(req)) {
    return res.status(403).json({ error: 'The device gallery is only readable from this device' })
  }
  next()
}

// GET /api/device — is this an on-device server, and may this client use it?
// The one route a LAN client may call: it answers "no" rather than 403ing, which
// is what lets the UI decide whether to show the On device tab at all.
router.get('/', (req, res) => {
  const available = galleryAvailable()
  const local = isLoopback(req)
  res.json({
    // The UI's gate: the gallery is readable *and* this client may read it.
    onDevice: available && local,
    available,
    local,
    // Folder names only — the absolute paths are the device's business.
    roots: local ? galleryRoots().map((r) => path.basename(r)) : [],
  })
})

// GET /api/device/clips — the gallery, paged and sorted like the clip pool.
router.get('/clips', sameDeviceOnly, (req, res) => {
  const offset = Math.max(0, parseInt(req.query.offset) || 0)
  const limit = Math.max(1, Math.min(200, parseInt(req.query.limit) || 50))
  const q = String(req.query.q ?? '')
    .trim()
    .toLowerCase()
  const all = listDeviceClips({ deleted: req.query.deleted === '1' }).filter(
    (c) => !q || c.name.toLowerCase().includes(q),
  )
  res.json({ files: sortClips(all, req.query).slice(offset, offset + limit), total: all.length })
})

// GET /api/device/clips/:id/poster — cached first frame, as for a pool clip
router.get('/clips/:id/poster', sameDeviceOnly, (req, res) => {
  const file = resolveDeviceClip(req.params.id)
  if (!file) return res.status(404).json({ error: 'No such clip on this device' })
  sendPoster(res, file)
})

// GET /api/device/clips/:id/content — the file itself. This is how a gallery
// clip reaches a project: the PWA reads the bytes here and uploads them to the
// ave server that owns the pool, so nothing is imported, transcribed or stored
// on the phone. sendFile handles byte ranges, so it also previews.
router.get('/clips/:id/content', sameDeviceOnly, (req, res) => {
  const file = resolveDeviceClip(req.params.id)
  if (!file) return res.status(404).json({ error: 'No such clip on this device' })
  res.sendFile(file)
})

// DELETE /api/device/clips/:id — "remove" a clip from the phone. Soft: the file
// stays where it is and is only hidden from this list (lib/device-deleted.js),
// because an unlink skips Android's trash and cannot be undone. Only called by
// the UI after the copy on the ave server was verified, and only with the
// user's confirmation. Loopback-only like every other route here.
router.delete('/clips/:id', sameDeviceOnly, (req, res) => {
  const file = resolveDeviceClip(req.params.id)
  if (!file) return res.status(404).json({ error: 'No such clip on this device' })
  try {
    markDeleted(file, statSync(file).size)
  } catch (err) {
    return res.status(500).json({ error: `Could not mark ${path.basename(file)} as deleted: ${err.message}` })
  }
  res.json({ ok: true })
})

// POST /api/device/clips/:id/restore — undo the soft delete.
router.post('/clips/:id/restore', sameDeviceOnly, (req, res) => {
  const file = resolveDeviceClip(req.params.id)
  if (!file) return res.status(404).json({ error: 'No such clip on this device' })
  res.json({ ok: restoreDeleted(file) })
})

export default router
