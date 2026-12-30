import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { selectArea } from './selection.js'

// The model is 48 MB and fetched on first use, so these run only where it already is.
const model = process.env.AVE_SEGMENT_MODEL || path.join(os.homedir(), '.cache/ave/efficientsam_ti_2025april.onnx')
const options = { skip: existsSync(model) ? false : 'needs the selection model' }

/** A red disc on grey, a third of the way across. */
function disc(dir) {
  const out = path.join(dir, 'disc.mp4')
  const inside = 'lt(hypot(X-213,Y-180),60)'
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `nullsrc=s=640x360:d=1,format=gbrp,geq=r='if(${inside},220,90)':g='if(${inside},30,90)':b='if(${inside},30,90)'`,
    '-pix_fmt',
    'yuv420p',
    out,
  ])
  return out
}

const spread = (ring, i) => Math.max(...ring.map((p) => p[i])) - Math.min(...ring.map((p) => p[i]))
const loop = [
  [0.2, 0.25],
  [0.47, 0.25],
  [0.47, 0.75],
  [0.2, 0.75],
]

test('a tap or a circle outlines the thing, and it can be taken away again', options, async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ave-select-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const input = disc(dir)

  for (const prompt of [{ point: [0.333, 0.5] }, { loop }]) {
    const { outline } = await selectArea(input, { t: 0, add: true, outline: [], ...prompt })
    assert.equal(outline.length, 1, JSON.stringify(prompt))
    assert.ok(Math.abs(spread(outline[0], 0) - 120 / 640) < 0.03, `width ${spread(outline[0], 0)}`)
    assert.ok(Math.abs(spread(outline[0], 1) - 120 / 360) < 0.05, `height ${spread(outline[0], 1)}`)
  }
  const { outline } = await selectArea(input, { t: 0, add: true, outline: [], loop })
  const gone = await selectArea(input, { t: 0, add: false, outline, loop })
  assert.deepEqual(gone.outline, [])
})
