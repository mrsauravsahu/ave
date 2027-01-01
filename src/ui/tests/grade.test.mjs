import test from 'node:test'
import assert from 'node:assert/strict'
import * as ui from '../src/lib/grade.ts'
import * as server from '../../server/lib/grade.js'

test('the preview and the render compute the same grade', () => {
  assert.deepEqual([...ui.COLOR_KEYS], server.COLOR_KEYS)
  // A small LUT that bends the channels, so a mix-up of axes would show.
  const n = 5
  const data = new Float32Array(n ** 3 * 3)
  for (let b = 0, i = 0; b < n; b++)
    for (let g = 0; g < n; g++)
      for (let r = 0; r < n; r++) {
        data[i++] = (r / (n - 1)) ** 0.8
        data[i++] = (b / (n - 1)) * 0.5 + 0.1
        data[i++] = 1 - g / (n - 1)
      }
  const lut = { size: n, data }
  const looks = [
    null,
    { exposure: 40, contrast: 30, highlights: -60, shadows: 50, saturation: -20, temperature: 35, tint: -15 },
    { contrast: -80, saturation: 90 },
  ]
  for (const look of looks) {
    for (const [table, strength] of [
      [null, 100],
      [lut, 100],
      [lut, 35],
    ]) {
      assert.deepEqual(ui.gradeCube(look, table, strength, 9).data, server.gradeCube(look, table, strength, 9).data)
    }
  }
})
