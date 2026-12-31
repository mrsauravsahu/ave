import test from 'node:test'
import assert from 'node:assert/strict'
import { draftUnsaved, footageOf, freshDraft } from './new-edit.js'

const seed = [
  { id: 'clip-0', source: 'a.mp4', inTime: 0, outTime: 5 },
  { id: 'clip-1', source: 'b.mp4', inTime: 0, outTime: 3 },
]
const len = (f) => ({ 'a.mp4': 5, 'b.mp4': 3 })[f]
const cut = [{ ...seed[0], outTime: 2 }]

test('an empty draft, the untouched sources and a saved edit have nothing to save', () => {
  assert.equal(draftUnsaved({ clips: [] }), false)
  assert.equal(draftUnsaved({ clips: seed, textOverlays: [] }, [], len), false)
  const edits = [
    {
      state: {
        layerNames: undefined,
        clips: [{ source: 'a.mp4', outTime: 2, inTime: 0, id: 'clip-0' }],
        hiddenTracks: [],
      },
    },
  ]
  assert.equal(draftUnsaved({ clips: cut, textOverlays: [], showSubtitles: true }, edits, len), false)
})

test('a cut, a text or a change since the save is unsaved', () => {
  assert.equal(draftUnsaved({ clips: cut }, [], len), true)
  assert.equal(draftUnsaved({ clips: seed, textOverlays: [{ id: 't' }] }, [], len), true)
  assert.equal(draftUnsaved({ clips: seed, layerGrades: { 0: [{ type: 'color', tint: 5 }] } }, [], len), true)
  assert.equal(draftUnsaved({ clips: cut, layerNames: { 'video:0': 'x' } }, [{ state: { clips: cut } }], len), true)
})

test('a new edit is empty and keeps the look; one video starts on the timeline', () => {
  const draft = {
    clips: cut,
    textOverlays: [{ id: 't' }],
    shapes: [{}],
    hiddenTracks: [1],
    renderOut: 4,
    defaultFont: 'F',
    subtitlePos: { top: 5 },
  }
  assert.deepEqual(freshDraft(draft, ['a.mp4', 'b.mp4'], len), {
    defaultFont: 'F',
    subtitlePos: { top: 5 },
    clips: [],
    textOverlays: [],
    audioClips: [],
  })
  assert.deepEqual(freshDraft(draft, ['a.mp4'], len).clips, [seed[0]])
  assert.deepEqual(footageOf(['a.mp4', 'freeze-a-1500.mp4', 'meme.mp4'], ['meme.mp4']), ['a.mp4'])
})
