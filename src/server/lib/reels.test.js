import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyReelStyle,
  reelAspectFor,
  REEL_STYLE_DEFAULT,
  normaliseReelStyle,
  reelEditState,
  resolveReelStyle,
  clipAccountRule,
  fallbackAccount,
  fitReel,
  pickMoments,
  reelLength,
  speechInOrder,
  usedLength,
  reelCount,
  reelSeconds,
  snapToAction,
} from './reels.js'

const action = (id, start, score) => ({ id, kind: 'action', start, end: start + 3, score })
const speech = (id, start, end, score) => ({ id, kind: 'speech', start, end, score, text: 'hello there' })

test('reel length and count are clamped, with defaults', () => {
  assert.equal(reelSeconds(undefined), 30)
  assert.equal(reelSeconds(3), 10)
  assert.equal(reelSeconds(500), 90)
  assert.equal(reelCount('2'), 2)
  assert.equal(reelCount(0), 1)
  assert.equal(reelCount(99), 50)
})

test('pickMoments fills the target, spreads moments, never reuses one across reels', () => {
  const cands = []
  for (let i = 0; i < 30; i++) cands.push(action(`m${i}`, i * 30, 1 - i / 100))
  const reels = pickMoments(cands, { count: 2, seconds: 15 })
  assert.equal(reels.length, 2)
  const all = reels.flat()
  assert.equal(new Set(all).size, all.length)
  for (const r of reels) {
    assert.ok(r.length >= 4 && r.length <= 6, `reel of ${r.length}`)
    const starts = r.map((id) => cands.find((c) => c.id === id).start)
    assert.deepEqual(
      starts,
      [...starts].sort((a, b) => a - b),
      'chronological',
    )
  }
})

test('pickMoments skips moments too close together', () => {
  const cands = [action('a', 100, 0.9), action('b', 105, 0.8), action('c', 200, 0.7)]
  assert.deepEqual(pickMoments(cands, { seconds: 30 }), [['a', 'c']])
})

test('a talking clip leans on speech', () => {
  const cands = [action('a', 100, 0.95), speech('s', 300, 306, 0.6)]
  assert.deepEqual(pickMoments(cands, { seconds: 5, type: 'talking' })[0], ['s'])
})

test('snapToAction moves a cut onto the biggest change in reach', () => {
  const motion = [0, 0, 0.1, 0.6, 0.2, 0]
  assert.equal(snapToAction(2.4, motion), 3)
  assert.equal(snapToAction(2.4, [0, 0, 0, 0, 0]), 2.4, 'nothing to cut on')
  assert.equal(snapToAction(2.4, null), 2.4)
})

test('fitReel keeps speech whole, trims action, and stops at the target', () => {
  const cands = [{ id: 'a', kind: 'action', start: 10, end: 18, score: 1 }, speech('s', 50, 57, 1), action('b', 90, 1)]
  const { clips, seconds } = fitReel(['a', 's', 'b'], cands, { source: 'x.mp4', seconds: 12 })
  assert.equal(clips[0].outTime - clips[0].inTime, 4)
  assert.deepEqual([clips[1].inTime, clips[1].outTime], [50, 57])
  assert.equal(clips.length, 3)
  assert.equal(seconds, 12)
  assert.equal(clips[2].outTime - clips[2].inTime, 1)
})

test('reelEditState captions only a reel with speech', () => {
  const ride = reelEditState({
    clips: [{ id: 'clip-0', source: 'x.mp4', inTime: 0, outTime: 3, moment: 'a', kind: 'action' }],
    name: 'R',
    prompt: 'p',
    planner: 'fallback',
    seconds: 30,
  })
  assert.equal(ride.showSubtitles, false)
  assert.equal(ride.clips[0].kind, undefined)
  const talk = reelEditState({
    clips: [{ id: 'clip-0', source: 'x.mp4', inTime: 0, outTime: 3, moment: 's', kind: 'speech' }],
    name: 'R',
    title: 'Hi',
    prompt: 'p',
    planner: 'model',
    seconds: 30,
  })
  assert.equal(talk.showSubtitles, true)
  assert.equal(talk.textOverlays[0].text, 'Hi')
  assert.equal(talk.reel.planner, 'model')
})

test("a clip's account: set on the clip, then pinned, then the only one, else the model picks", () => {
  const accounts = [
    { account: 'codewithsahu', description: '' },
    { account: 'explorewithsahu', description: 'biking in Bangalore' },
  ]
  assert.deepEqual(clipAccountRule({ sourceAccount: 'codewithsahu', pinned: 'explorewithsahu', accounts }), {
    account: 'codewithsahu',
    how: 'set on the clip',
  })
  assert.deepEqual(clipAccountRule({ pinned: 'explorewithsahu', accounts }), {
    account: 'explorewithsahu',
    how: 'pinned in Settings',
  })
  assert.deepEqual(clipAccountRule({ accounts: [accounts[1]] }), {
    account: 'explorewithsahu',
    how: 'the only account',
  })
  assert.deepEqual(clipAccountRule({ accounts: [] }), { account: null, how: 'no accounts yet' })
  // Two accounts, one described: still the model's call, so a coding clip is
  // not handed to the biking account just because only it has a description.
  assert.deepEqual(clipAccountRule({ accounts }), { pick: ['codewithsahu', 'explorewithsahu'] })
})

test('without the model, the only described account is used, else none', () => {
  const a = [
    { account: 'a', description: 'rides' },
    { account: 'b', description: '' },
    { account: 'c', description: 'cooking' },
  ]
  assert.equal(fallbackAccount(['a', 'b'], a), 'a')
  assert.equal(fallbackAccount(['a', 'b', 'c'], a), null)
  assert.equal(fallbackAccount(['b'], a), null)
})

test('speech is never cut: a thought that does not fit is skipped, action fills the rest', () => {
  const cands = [action('a', 10, 1), speech('s1', 40, 52, 1), speech('s2', 70, 74, 1), action('b', 100, 1)]
  // 3 s of action, then 12 s of speech would overshoot a 10 s cap: skipped whole.
  const { clips, seconds } = fitReel(['a', 's1', 's2', 'b'], cands, { source: 'x.mp4', seconds: 10, max: 10 })
  assert.deepEqual(
    clips.map((c) => c.moment),
    ['a', 's2', 'b'],
  )
  const s2 = clips.find((c) => c.moment === 's2')
  assert.deepEqual([s2.inTime, s2.outTime], [70, 74])
  assert.ok(seconds <= 10)
  assert.equal(usedLength(cands[1]), 12, 'speech is used at its full length')
})

test("a reel's first thought is kept whole even past the cap, so a reel is never empty", () => {
  const cands = [speech('s', 5, 40, 1)]
  const { clips } = fitReel(['s'], cands, { source: 'x.mp4', seconds: 15, max: 20 })
  assert.deepEqual([clips[0].inTime, clips[0].outTime], [5, 40])
})

test("spoken moments play in the order they were said, in speech's slots", () => {
  const cands = [speech('late', 300, 305, 1), action('x', 100, 1), speech('early', 50, 55, 1)]
  assert.deepEqual(speechInOrder(['late', 'x', 'early'], cands), ['early', 'x', 'late'])
})

test('length: presets are ranges, precise is exact, default short', () => {
  assert.deepEqual(reelLength({}), { mode: 'short', min: 15, target: 22, max: 30 })
  assert.deepEqual(reelLength({ length: 'medium' }), { mode: 'medium', min: 30, target: 45, max: 60 })
  assert.deepEqual(reelLength({ length: 'precise', seconds: 20 }), { mode: 'precise', min: 20, target: 20, max: 20 })
  assert.equal(reelLength({ length: 'precise', seconds: 500 }).max, 90)
})

test('pickMoments never passes the top of the range; a too-long thought is left out', () => {
  const cands = [speech('long', 10, 40, 1), action('a', 100, 0.9), action('b', 200, 0.8)]
  const [r] = pickMoments(cands, { count: 1, seconds: 8, max: 10 })
  assert.deepEqual(r, ['a', 'b'])
  // Only a long thought left: it is used alone and whole, not dropped.
  const [only] = pickMoments([speech('long', 10, 40, 1)], { count: 1, seconds: 8, max: 10 })
  assert.deepEqual(only, ['long'])
})

test('reel style: defaults <- account <- this run; one font sets both', () => {
  const account = {
    titleFont: 'Bowlby One',
    subtitleSize: 80,
    subtitleShadow: { enabled: true, dx: -3, dy: 3, opacity: 0.6, color: '#112233' },
  }
  const st = resolveReelStyle(account, { font: 'Britti Sans Trial', titleSize: 900 })
  assert.equal(st.titleFont, 'Britti Sans Trial', "the run's font wins over the account's")
  assert.equal(st.subtitleFont, 'Britti Sans Trial')
  assert.equal(st.titleSize, 240, 'sizes are clamped')
  assert.equal(st.subtitleSize, 80, "the account's size stays when the run says nothing")
  assert.deepEqual(st.subtitleShadow, { enabled: true, dx: -3, dy: 3, opacity: 0.6, color: '112233' })
  assert.equal(st.titleShadow, null)
  // A run can turn the account's shadow off.
  assert.equal(resolveReelStyle(account, { subtitleShadow: { enabled: false } }).subtitleShadow, null)
  assert.deepEqual(resolveReelStyle({}, {}), REEL_STYLE_DEFAULT)
  assert.deepEqual(normaliseReelStyle({ titleSize: 'x', bogus: 1 }), {})
})

test('reelEditState puts the style on the title and the subtitles', () => {
  const clips = [{ id: 'c0', source: 'x.mp4', inTime: 0, outTime: 4, moment: 'm1', kind: 'speech' }]
  const shadow = { enabled: true, dx: -4, dy: 4, opacity: 0.55, color: '000000' }
  const st = reelEditState({
    clips,
    name: 'r',
    title: 'Hello',
    prompt: 'p',
    planner: 'model',
    seconds: 4,
    style: {
      ...REEL_STYLE_DEFAULT,
      titleFont: 'Bowlby One',
      titleSize: 90,
      titleShadow: shadow,
      subtitleFont: 'Britti Sans Trial',
      subtitleSize: 80,
      subtitleShadow: shadow,
    },
  })
  assert.equal(st.textOverlays[0].font, 'Bowlby One')
  assert.equal(st.textOverlays[0].pos.size, 90)
  assert.deepEqual(st.textOverlays[0].shadow, shadow)
  assert.equal(st.defaultFont, 'Britti Sans Trial')
  assert.equal(st.subtitlePos.size, 80)
  assert.deepEqual(st.subtitleShadow, shadow)
  const plain = reelEditState({ clips, name: 'r', title: 'Hi', prompt: 'p', planner: 'model', seconds: 4 })
  assert.equal(plain.textOverlays[0].pos.size, 72)
  assert.equal(plain.subtitleShadow, undefined)
  assert.equal(plain.defaultFont, undefined)
})

test('applyReelStyle restyles a finished reel and leaves its cuts alone', () => {
  const clips = [{ id: 'c0', source: 'x.mp4', inTime: 1, outTime: 5, moment: 'm1', kind: 'speech' }]
  const before = reelEditState({
    clips,
    name: 'r',
    title: 'Hello',
    prompt: 'p',
    planner: 'model',
    seconds: 4,
    style: {
      ...REEL_STYLE_DEFAULT,
      subtitleFont: 'Old Font',
      subtitleShadow: { enabled: true, dx: -4, dy: 4, opacity: 0.5, color: '000000' },
    },
  })
  const shadow = { enabled: true, dx: -6, dy: 6, opacity: 0.8, color: '111111' }
  const after = applyReelStyle(before, {
    ...REEL_STYLE_DEFAULT,
    titleFont: 'Bowlby One',
    titleSize: 100,
    titleShadow: shadow,
    subtitleSize: 80,
  })
  assert.deepEqual(after.clips, before.clips)
  assert.equal(after.textOverlays[0].text, 'Hello')
  assert.equal(after.textOverlays[0].font, 'Bowlby One')
  assert.equal(after.textOverlays[0].pos.size, 100)
  assert.equal(after.textOverlays[0].pos.top, 22, 'placement kept')
  assert.deepEqual(after.textOverlays[0].shadow, shadow)
  assert.equal(after.subtitlePos.size, 80)
  assert.equal(after.subtitleShadow, undefined, 'a shadow turned off is removed')
  assert.equal(after.defaultFont, undefined, 'back to the default font')
  assert.equal(before.defaultFont, 'Old Font', 'pure: the input is untouched')
})

test("outline and box: defaults are today's look; account and run can change or drop them", () => {
  assert.equal(REEL_STYLE_DEFAULT.titleOutline, 3)
  assert.equal(REEL_STYLE_DEFAULT.subtitleOutline, 2)
  assert.deepEqual(REEL_STYLE_DEFAULT.subtitleBox, { enabled: true, color: '000000', opacity: 0.35 })
  const st = resolveReelStyle(
    { titleOutline: 0, subtitleBox: { enabled: true, color: '#FF0000', opacity: 0.8 } },
    { subtitleOutline: 4.2, titleBox: null },
  )
  assert.equal(st.titleOutline, 0)
  assert.equal(st.subtitleOutline, 4)
  assert.equal(st.titleBox, null)
  assert.deepEqual(st.subtitleBox, { enabled: true, color: 'ff0000', opacity: 0.8 })
  // Out of range is clamped, junk ignored.
  assert.deepEqual(normaliseReelStyle({ titleOutline: 99, subtitleOutline: 'x', titleBox: { enabled: false } }), {
    titleOutline: 12,
    titleBox: null,
  })
})

test("outline and box land in the edit's own fields, for the editor and the render", () => {
  const clips = [{ id: 'c0', source: 's.mp4', inTime: 0, outTime: 5, kind: 'speech' }]
  const style = resolveReelStyle(
    {},
    {
      titleOutline: 0,
      titleBox: null,
      subtitleOutline: 5,
      subtitleBox: { enabled: true, color: '112233', opacity: 0.6 },
    },
  )
  const s = reelEditState({ clips, name: 'r', title: 'Hi', prompt: 'p', planner: 'model', seconds: 20, style })
  assert.equal(s.textOverlays[0].outline, 0)
  assert.equal(s.textOverlays[0].background, null)
  assert.equal(s.subtitleOutline, 5)
  assert.deepEqual(s.subtitleBackground, { enabled: true, color: '112233', opacity: 0.6 })
  // Restyled: no box -> the box is switched off, a title box gets its colour and opacity.
  const again = applyReelStyle(
    s,
    resolveReelStyle({}, { subtitleBox: null, titleBox: { enabled: true, color: '000000', opacity: 0.5 } }),
  )
  assert.equal(again.subtitleBackground.enabled, false)
  assert.equal(again.textOverlays[0].background, '#000000')
  assert.equal(again.textOverlays[0].backgroundOpacity, 0.5)
  assert.equal(again.subtitleOutline, 2)
})

test('a reel keeps the whole picture: landscape footage is contained in 9:16', () => {
  assert.equal(reelAspectFor(3840, 2160), '16:9-in-9:16')
  assert.equal(reelAspectFor(1920, 1440), '4:3-in-9:16')
  assert.equal(reelAspectFor(1080, 1920), '9:16')
  // A phone clip stored landscape but shown upright.
  assert.equal(reelAspectFor(1920, 1080, 90), '9:16')
  assert.equal(reelAspectFor(0, 0), '16:9-in-9:16')
})
