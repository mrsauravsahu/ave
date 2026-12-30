import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, peakDb, renderEdit, runs, uploadVideo, videoRate } from './fixtures/render.mjs'

// Renders edits with melt and reads the output back frame by frame. Each
// source is one solid colour, so a frame that shows the wrong colour at a
// point is a frame where the wrong layer is on top: the "flash" of the main
// track through a layer that should cover it.

test.describe.configure({ mode: 'default' })

const FULL = { x: 0, y: 0, width: 100, height: 100 }
const CENTRE = [50, 50]
const FPS = 30

test.describe('rendered output', () => {
  test.setTimeout(180000)
  let projectName
  const src = {}

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'render')
    for (const color of ['red', 'green', 'blue', 'yellow']) {
      const file = await generateSolidColorVideo(color, 6)
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename
    }
  })

  test.afterAll(() => cleanupTestProject(projectName))

  const state = (clips) => ({ clips, textOverlays: [], audioClips: [], showSubtitles: false })

  test('back-to-back full-frame layers never let the main track show between them', async ({ request }) => {
    // Times that round differently in and out (x.5 frames), as cuts made by
    // dragging do.
    const out = await renderEdit(
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 4 },
        {
          id: 'a',
          source: src.blue,
          track: 1,
          inTime: 0.35,
          outTime: 1.6,
          assembledInTime: 0,
          assembledOutTime: 1.25,
          layout: FULL,
        },
        {
          id: 'b',
          source: src.green,
          track: 1,
          inTime: 0.2,
          outTime: 1.95,
          assembledInTime: 1.25,
          assembledOutTime: 3,
          layout: FULL,
        },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE])
    const covered = centre.slice(0, 3 * FPS)
    expect(runs(covered).map((r) => r.color)).toEqual(['blue', 'green'])
  })

  test('a layer that starts at a main-track cut covers the clip after the cut from its first frame', async ({
    request,
  }) => {
    // Three main clips of 1.25s: summed frame by frame they drift from the
    // seconds the editor shows. The layer starts where the third clip does.
    const cut = (id, source) => ({ id, source, inTime: 0.35, outTime: 1.6 })
    const out = await renderEdit(
      request,
      projectName,
      state([
        cut('m1', src.red),
        cut('m2', src.yellow),
        cut('m3', src.green),
        cut('m4', src.red),
        {
          id: 'l',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 1.25,
          assembledInTime: 2.5,
          assembledOutTime: 3.75,
          layout: FULL,
        },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE])
    // The green clip plays under the layer from 2.5 to 3.75: none of it shows.
    expect(centre.slice(0, 5 * FPS)).not.toContain('green')
    expect(runs(centre).map((r) => r.color)).toEqual(['red', 'yellow', 'blue', 'red'])
  })

  test("the main track keeps the editor's timing across many cuts", async ({ request }) => {
    const colors = ['red', 'yellow', 'green', 'blue']
    const clips = Array.from({ length: 8 }, (_, i) => ({
      id: `c${i}`,
      source: src[colors[i % 4]],
      inTime: 0.35,
      outTime: 1.6,
    }))
    const out = await renderEdit(request, projectName, state(clips))
    const [centre] = await frameColors(out, [CENTRE])
    const starts = runs(centre).map((r) => r.from)
    // Clip i starts at i * 1.25s on the editor's timeline.
    expect(starts).toEqual(clips.map((_, i) => Math.round(i * 1.25 * FPS)))
  })

  test('a layer longer than its source holds its last frame instead of dropping out', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 4 },
        {
          id: 'l',
          source: src.blue,
          track: 1,
          inTime: 5,
          outTime: 7,
          assembledInTime: 1,
          assembledOutTime: 3,
          layout: FULL,
        },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE])
    expect(runs(centre).map((r) => [r.color, r.from, r.to])).toEqual([
      ['red', 0, 29],
      ['blue', 30, 89],
      ['red', 90, 119],
    ])
  })

  test('a source at another frame rate keeps its sound', async ({ request }) => {
    // The edit runs at the first clip's 30fps, so the 25fps clip is retimed
    // first; the retimed copy used to be made without audio.
    const file = await generateSolidColorVideo('blue', 3, { fps: 25, tone: true })
    const blue25 = (await uploadVideo(request, projectName, file, 'blue-25.mp4')).filename
    const out = await renderEdit(
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 2 },
        { id: 't', source: blue25, inTime: 0, outTime: 2 },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE])
    expect(runs(centre).map((r) => [r.color, r.from])).toEqual([
      ['red', 0],
      ['blue', 60],
    ])
    expect(await peakDb(out, 2.2, 1.5)).toBeGreaterThan(-30)
  })

  test('a layer fills its box where the editor draws it, at any box shape', async ({ request }) => {
    // The explainer layout: a 5:4 box on the right of a 16:9 frame. The preview
    // draws the layer object-cover in that box, so the render must fill it too.
    const base = `/api/projects/${encodeURIComponent(projectName)}`
    expect((await request.patch(`${base}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    try {
      const out = await renderEdit(
        request,
        projectName,
        state([
          { id: 'm', source: src.red, inTime: 0, outTime: 1 },
          {
            id: 'l',
            source: src.blue,
            track: 1,
            inTime: 0,
            outTime: 1,
            assembledInTime: 0,
            assembledOutTime: 1,
            layout: { x: 48, y: 15, width: 49.2, height: 70 },
          },
        ]),
      )
      const inside = [
        [50, 17],
        [95, 17],
        [50, 83],
        [95, 83],
        [72, 50],
      ]
      const outside = [
        [45, 50],
        [72, 12],
        [72, 88],
        [99, 50],
      ]
      const colors = await frameColors(out, [...inside, ...outside])
      const at = colors.map((c) => c[15])
      expect(at.slice(0, inside.length), 'inside the box').toEqual(inside.map(() => 'blue'))
      expect(at.slice(inside.length), 'outside the box').toEqual(outside.map(() => 'red'))
    } finally {
      await request.patch(`${base}/aspect`, { data: { aspect: '9:16' } })
    }
  })

  test('a layer with a fade fades in and out over the track below', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 3 },
        {
          id: 'l',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 2,
          assembledInTime: 0.5,
          assembledOutTime: 2.5,
          layout: FULL,
          filters: [{ type: 'transition', kind: 'fade', duration: 0.5 }],
        },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE], { raw: true })
    const blueShare = (f) => centre[f][2] / (centre[f][0] + centre[f][2])
    expect(blueShare(14)).toBeLessThan(0.1) // before the layer
    expect(blueShare(22)).toBeGreaterThan(0.25) // halfway into the fade in
    expect(blueShare(22)).toBeLessThan(0.75)
    expect(blueShare(45)).toBeGreaterThan(0.9) // fully in
    expect(blueShare(67)).toBeGreaterThan(0.25) // fading out
    expect(blueShare(67)).toBeLessThan(0.75)
    expect(blueShare(80)).toBeLessThan(0.1) // gone
  })

  test("the edit runs at the main track's frame rate, whatever clip is listed first", async ({ request }) => {
    const file = await generateSolidColorVideo('blue', 3, { fps: 25 })
    const blue25 = (await uploadVideo(request, projectName, file, 'blue-25-layer.mp4')).filename
    const out = await renderEdit(
      request,
      projectName,
      state([
        {
          id: 'l',
          source: blue25,
          track: 1,
          inTime: 0,
          outTime: 1,
          assembledInTime: 0,
          assembledOutTime: 1,
          layout: { x: 50, y: 0, width: 50, height: 50 },
        },
        { id: 'm', source: src.red, inTime: 0, outTime: 2 },
      ]),
    )
    expect(await videoRate(out)).toBe('30/1')
  })

  test('a main-track clip with a fade fades from and to black', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state([
        {
          id: 'a',
          source: src.red,
          inTime: 0,
          outTime: 2,
          filters: [{ type: 'transition', kind: 'fade', duration: 0.5 }],
        },
        { id: 'b', source: src.blue, inTime: 0, outTime: 2 },
      ]),
    )
    const [centre] = await frameColors(out, [CENTRE], { raw: true })
    const red = (f) => centre[f][0]
    expect(red(0)).toBeLessThan(40) // black at the start
    expect(red(7)).toBeGreaterThan(70) // halfway in
    expect(red(7)).toBeLessThan(200)
    expect(red(30)).toBeGreaterThan(230) // fully in
    expect(red(59)).toBeLessThan(40) // out to black at the cut
    expect(centre[62][2]).toBeGreaterThan(230) // the next clip has no fade
  })
})
