import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipPreZero } from './pre-zero.js'

test('a layer clip before 0:00 starts at 0:00 and skips the cut footage', () => {
  const s = clipPreZero({
    clips: [{ id: 'a', track: 1, inTime: 2, outTime: 6, speed: 2, assembledInTime: -1, assembledOutTime: 1 }],
  })
  assert.deepEqual([s.clips[0].inTime, s.clips[0].assembledInTime, s.clips[0].assembledOutTime], [4, 0, 1])
})
test('main track, in-range items and the input stay as they are', () => {
  const input = {
    clips: [{ id: 'm', inTime: 0, outTime: 3 }],
    textOverlays: [{ inTime: 1, outTime: 2 }],
    shapes: [{ inTime: -2, outTime: 1 }],
    audioClips: [{ startTime: -1, duration: 3 }],
  }
  const s = clipPreZero(input)
  assert.equal(s.clips[0], input.clips[0])
  assert.equal(s.shapes[0].inTime, 0)
  assert.deepEqual([s.audioClips[0].startTime, s.audioClips[0].duration, s.audioClips[0].skip], [0, 2, 1])
  assert.equal(input.shapes[0].inTime, -2)
})
test('items wholly before 0:00 are dropped, not rendered with a negative length', () => {
  const s = clipPreZero({
    clips: [
      { id: 'm', inTime: 0, outTime: 3 },
      { id: 'l', track: 1, inTime: 0, outTime: 1, assembledInTime: -3, assembledOutTime: -2 },
    ],
    textOverlays: [{ inTime: -3, outTime: -1 }],
    shapes: [{ inTime: -3, outTime: 0 }],
    audioClips: [{ startTime: -4, duration: 2 }],
  })
  assert.deepEqual(
    s.clips.map((c) => c.id),
    ['m'],
  )
  assert.equal(s.textOverlays.length + s.shapes.length + s.audioClips.length, 0)
})
