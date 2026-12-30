import { Router } from 'express'
import { existsSync, readFileSync, readdirSync } from 'fs'
import path from 'path'
import { listLuts, resolveLut, LUT_ROOTS } from '../lib/luts.js'
import { hdrCorrectionCube } from '../lib/hdr-preview.js'

const router = Router({ mergeParams: true })

// GET /api/projects/:name/renderers/luts/library
// Returns the list of all available LUTs across every LUT root.
router.get('/luts/library', (req, res) => {
  const luts = listLuts()
  res.json(
    luts.map((l) => ({
      id: l.id,
      name: l.name,
      category: l.category,
      thumbnail: l.thumbnailPath
        ? `/api/projects/${req.params.name}/renderers/luts/thumbnails/${l.thumbnailPath.cat}/${l.thumbnailPath.stem}.jpg`
        : null,
    })),
  )
})

// GET /api/projects/:name/renderers/luts/thumbnails/:category/:filename
router.get('/luts/thumbnails/:category/:filename', (req, res) => {
  const { category, filename } = req.params
  // Each LUT pack keeps its own previews, so look in all of them.
  const thumbPath = LUT_ROOTS.filter((r) => r.thumbs)
    .map((r) => ({ root: r.thumbs, file: path.join(r.thumbs, category, filename) }))
    .find(({ root, file }) => file.startsWith(root + path.sep) && existsSync(file))?.file
  if (!thumbPath) return res.status(404).json({ error: 'Thumbnail not found' })
  res.setHeader('Content-Type', 'image/jpeg')
  res.sendFile(thumbPath)
})

// GET /api/projects/:name/renderers/mlt/luts/hdr
// The HDR -> BT.709 correction the producer applies to an HLG source, as one
// cube, so the preview can show the colour the render produces instead of
// whatever the browser makes of the raw HLG file.
router.get('/:id/luts/hdr', (req, res) => {
  if (req.params.id !== 'mlt') return res.status(404).json({ error: 'Unknown renderer' })
  const cube = hdrCorrectionCube()
  if (!cube) return res.status(404).json({ error: 'No HDR correction LUT' })
  res.setHeader('Content-Type', 'text/plain')
  res.send(cube)
})

// GET /api/projects/:name/renderers/:id/luts
// The .cube text of an installed LUT, named by the `lut` query param.
router.get('/:id/luts', (req, res) => {
  if (req.params.id !== 'mlt') return res.status(404).json({ error: 'Unknown renderer' })

  const { lut } = req.query // relative path like "negative_color/fuji_superia_200.cube"

  const lutPath = resolveLut(lut)
  if (!lutPath) return res.status(404).json({ error: 'LUT not found' })
  res.setHeader('Content-Type', 'text/plain')
  res.send(readFileSync(lutPath, 'utf-8'))
})

export default router
