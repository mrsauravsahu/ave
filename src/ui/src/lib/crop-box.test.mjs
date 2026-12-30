import test from 'node:test'
import assert from 'node:assert/strict'
import { boxBetween, dragBox } from './crop-box.ts'

const near = (box, x, y, width, height) => {
  for (const [k, v] of Object.entries({ x, y, width, height }))
    assert.ok(Math.abs(box[k] - v) < 1e-9, `${k} is ${box[k]}, not ${v}`)
}

test('a box drawn in any direction spans the two points', () => {
  near(boxBetween({ x: 0.2, y: 0.3 }, { x: 0.5, y: 0.7 }), 0.2, 0.3, 0.3, 0.4)
  near(boxBetween({ x: 0.5, y: 0.7 }, { x: 0.2, y: 0.3 }), 0.2, 0.3, 0.3, 0.4)
})

test('a box drawn past the edge stops there, and a sliver keeps the smallest side', () => {
  near(boxBetween({ x: 0.9, y: 0.5 }, { x: 1.4, y: -0.2 }), 0.9, 0, 0.1, 0.5)
  near(boxBetween({ x: 1, y: 1 }, { x: 1, y: 1 }, 0.02), 0.98, 0.98, 0.02, 0.02)
})

test('resizing keeps to the smallest side it is given', () => {
  const box = { x: 0.2, y: 0.2, width: 0.03, height: 0.03 }
  near(dragBox(box, 'se', -0.5, -0.5, false, 0.02), 0.2, 0.2, 0.02, 0.02)
})
