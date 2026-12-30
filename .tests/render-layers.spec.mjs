import { test, expect } from '@playwright/test'
import { writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { generateCheckerVideo, generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, grabFrame, regionStats, renderEdit, runs, uploadVideo, videoSize } from './fixtures/render.mjs'
import { localFamilies } from '../src/server/lib/fonts.js'

// Renders one edit per layer kind (video, text, subtitle, shape) with melt and
// checks the output frames: that each layer draws where and when the editor
// puts it, and nowhere else. The project is 16:9 so a 1280x720 source fills the
// frame exactly and percentages mean the same thing in the source and output.

test.describe.configure({ mode: 'default' })

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECTS_DIR = path.resolve(__dirname, '..', 'projects')
const FPS = 30

// A sharp 40px checkerboard has a luma deviation near 127; blurred, far less.
const SHARP = 90
const BLURRED = 40

const state = (clips, extra = {}) => ({
  clips,
  textOverlays: [],
  shapes: [],
  audioClips: [],
  showSubtitles: false,
  ...extra,
})

test.describe('rendered layers', () => {
  test.setTimeout(180000)
  let projectName
  const src = {}

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'layers')
    const base = `/api/projects/${encodeURIComponent(projectName)}`
    expect((await request.patch(`${base}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    for (const color of ['red', 'blue']) {
      const file = await generateSolidColorVideo(color, 4)
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename
    }
    src.checker = (await uploadVideo(request, projectName, await generateCheckerVideo(4), 'checker.mp4')).filename
  })

  test.afterAll(() => cleanupTestProject(projectName))

  test.describe('4:3 picture in a 9:16 frame', () => {
    // A 2160x1620 band centred in 2160x3840: the picture runs from 28.9% to 71.1%.
    const PICTURE = { x: 0, y: 30, width: 100, height: 40 }
    const ABOVE = { x: 0, y: 0, width: 100, height: 27 }
    const BELOW = { x: 0, y: 73, width: 100, height: 27 }
    const inBand = (y) => 28.9 + (y / 100) * 42.2

    test.beforeAll(async ({ request }) => {
      const base = `/api/projects/${encodeURIComponent(projectName)}`
      expect((await request.patch(`${base}/aspect`, { data: { aspect: '4:3-in-9:16' } })).ok()).toBeTruthy()
    })

    test.afterAll(async ({ request }) => {
      await request.patch(`/api/projects/${encodeURIComponent(projectName)}/aspect`, { data: { aspect: '16:9' } })
    })

    test('the file is vertical, the picture fills the band, and above and below are black', async ({ request }) => {
      // The 16:9 checkerboard shows it is cropped to 4:3, not squeezed or shrunk.
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.checker, inTime: 0, outTime: 1 }]),
      )
      expect(await videoSize(out)).toEqual([2160, 3840])
      const f = await grabFrame(out, 15)
      expect(regionStats(f, PICTURE).std, 'picture').toBeGreaterThan(SHARP)
      expect(regionStats(f, { x: 0, y: 30, width: 8, height: 40 }).std, 'left edge of the picture').toBeGreaterThan(
        SHARP,
      )
      expect(regionStats(f, { x: 92, y: 30, width: 8, height: 40 }).std, 'right edge of the picture').toBeGreaterThan(
        SHARP,
      )
      for (const rect of [ABOVE, BELOW]) {
        const bar = regionStats(f, rect)
        expect(bar.mean, 'bar is black').toBeLessThan(5)
        expect(bar.std, 'bar is flat').toBeLessThan(5)
      }
    })

    test('a layer is placed inside the picture, not the frame', async ({ request }) => {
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
            layout: { x: 50, y: 50, width: 50, height: 50 },
          },
        ]),
      )
      expect(await videoSize(out)).toEqual([2160, 3840])
      const [layer, main, above, below] = await frameColors(out, [
        [75, inBand(75)],
        [25, inBand(25)],
        [50, 10],
        [50, 90],
      ])
      expect([layer[15], main[15], above[15], below[15]]).toEqual(['blue', 'red', 'black', 'black'])
    })

    test('a shape is placed inside the picture and a blur stays in it', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.checker, inTime: 0, outTime: 1 }], {
          shapes: [
            {
              id: 's',
              shape: 'rect',
              inTime: 0,
              outTime: 1,
              layout: { x: 25, y: 25, width: 50, height: 50 },
              blur: 40,
            },
          ],
        }),
      )
      const f = await grabFrame(out, 15)
      expect(regionStats(f, { x: 35, y: inBand(35), width: 30, height: 12 }).std, 'inside the shape').toBeLessThan(
        BLURRED,
      )
      expect(regionStats(f, { x: 0, y: 30, width: 20, height: 40 }).std, 'beside the shape').toBeGreaterThan(SHARP)
      expect(regionStats(f, ABOVE).mean, 'bar above').toBeLessThan(5)
    })

    test('text may sit in the bar above the picture', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 1 }], {
          textOverlays: [
            { id: 't', text: 'HELLO', inTime: 0, outTime: 1, pos: { top: 5, size: 120, halign: 'centre', margin: 0 } },
          ],
        }),
      )
      const f = await grabFrame(out, 15)
      expect(
        regionStats(f, { x: 10, y: 5, width: 80, height: 10 }).white,
        'in the bar, where it was put',
      ).toBeGreaterThan(0.01)
      expect(regionStats(f, PICTURE).white, 'not pulled into the picture').toBe(0)
    })
  })

  test.describe('video layer', () => {
    test('a layer shows in its box only while it is on the timeline', async ({ request }) => {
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
            outTime: 1,
            assembledInTime: 1,
            assembledOutTime: 2,
            layout: { x: 50, y: 50, width: 50, height: 50 },
          },
        ]),
      )
      const [inBox, outBox] = await frameColors(out, [
        [75, 75],
        [25, 25],
      ])
      expect(runs(inBox).map((r) => [r.color, r.from, r.to])).toEqual([
        ['red', 0, 29],
        ['blue', 30, 59],
        ['red', 60, 89],
      ])
      expect(runs(outBox).map((r) => r.color)).toEqual(['red'])
    })

    test('a higher track covers a lower one where they overlap', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([
          { id: 'm', source: src.red, inTime: 0, outTime: 2 },
          {
            id: 'a',
            source: src.checker,
            track: 1,
            inTime: 0,
            outTime: 2,
            assembledInTime: 0,
            assembledOutTime: 2,
            layout: { x: 0, y: 0, width: 60, height: 100 },
          },
          {
            id: 'b',
            source: src.blue,
            track: 2,
            inTime: 0,
            outTime: 2,
            assembledInTime: 0,
            assembledOutTime: 2,
            layout: { x: 40, y: 0, width: 60, height: 100 },
          },
        ]),
      )
      const [overlap, right] = await frameColors(out, [
        [50, 50],
        [90, 50],
      ])
      expect(overlap[30]).toBe('blue')
      expect(right[30]).toBe('blue')
      const frame = await grabFrame(out, 30)
      expect(
        regionStats(frame, { x: 5, y: 10, width: 30, height: 80 }).std,
        'the lower layer still shows left of the overlap',
      ).toBeGreaterThan(SHARP)
    })
  })

  test.describe('text layer', () => {
    const text = {
      id: 't',
      text: 'HELLO',
      inTime: 1,
      outTime: 2,
      pos: { top: 40, size: 120, halign: 'centre', margin: 0 },
    }

    test('text draws in its place while it is on the timeline', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 3 }], { textOverlays: [text] }),
      )
      const band = { x: 20, y: 38, width: 60, height: 20 }
      expect(regionStats(await grabFrame(out, 45), band).white, 'text during its range').toBeGreaterThan(0.02)
      expect(regionStats(await grabFrame(out, 15), band).white, 'no text before').toBe(0)
      expect(regionStats(await grabFrame(out, 75), band).white, 'no text after').toBe(0)
      expect(
        regionStats(await grabFrame(out, 45), { x: 0, y: 75, width: 100, height: 25 }).white,
        'nothing far from it',
      ).toBe(0)
    })
  })

  test.describe('subtitle layer', () => {
    test.beforeAll(() => {
      const srt = '1\n00:00:01,000 --> 00:00:02,000\nHELLO THERE\n\n'
      writeFileSync(path.join(PROJECTS_DIR, projectName, 'public', src.red.replace(/\.[^.]+$/, '.subtitle.srt')), srt)
    })

    const band = { x: 10, y: 64, width: 80, height: 20 }

    test('subtitles draw at the subtitle position during their line', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 3 }], { showSubtitles: true }),
      )
      expect(regionStats(await grabFrame(out, 45), band).white, 'line on screen').toBeGreaterThan(0.02)
      expect(regionStats(await grabFrame(out, 15), band).white, 'no line before').toBe(0)
      expect(regionStats(await grabFrame(out, 75), band).white, 'no line after').toBe(0)
    })

    test('subtitles turned off draw nothing', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 3 }], { showSubtitles: false }),
      )
      expect(regionStats(await grabFrame(out, 45), band).white).toBe(0)
    })
  })

  test.describe('shape layer', () => {
    const box = { x: 25, y: 25, width: 50, height: 50 }
    const inside = { x: 35, y: 35, width: 30, height: 30 }
    const outsides = {
      left: { x: 0, y: 0, width: 20, height: 100 },
      right: { x: 80, y: 0, width: 20, height: 100 },
      top: { x: 25, y: 0, width: 50, height: 20 },
      bottom: { x: 25, y: 80, width: 50, height: 20 },
    }

    test('a blur blurs only inside its shape, and only during its range', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.checker, inTime: 0, outTime: 3 }], {
          shapes: [{ id: 's', shape: 'rect', inTime: 1, outTime: 2, layout: box, blur: 40 }],
        }),
      )
      const during = await grabFrame(out, 45)
      expect(regionStats(during, inside).std, 'inside the shape').toBeLessThan(BLURRED)
      for (const [side, rect] of Object.entries(outsides)) {
        expect(regionStats(during, rect).std, `${side} of the shape`).toBeGreaterThan(SHARP)
      }
      expect(regionStats(await grabFrame(out, 15), inside).std, 'before its range').toBeGreaterThan(SHARP)
      expect(regionStats(await grabFrame(out, 75), inside).std, 'after its range').toBeGreaterThan(SHARP)
    })

    test('an ellipse blur leaves the corners of its box sharp', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.checker, inTime: 0, outTime: 2 }], {
          shapes: [
            {
              id: 's',
              shape: 'ellipse',
              inTime: 0,
              outTime: 2,
              layout: { x: 10, y: 10, width: 80, height: 80 },
              blur: 40,
            },
          ],
        }),
      )
      const f = await grabFrame(out, 30)
      expect(regionStats(f, { x: 40, y: 40, width: 20, height: 20 }).std, 'centre').toBeLessThan(BLURRED)
      expect(regionStats(f, { x: 10, y: 10, width: 8, height: 8 }).std, 'corner of the box').toBeGreaterThan(SHARP)
    })

    test('a blur shape over a layer blurs the layer too', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state(
          [
            { id: 'm', source: src.red, inTime: 0, outTime: 2 },
            {
              id: 'l',
              source: src.checker,
              track: 1,
              inTime: 0,
              outTime: 2,
              assembledInTime: 0,
              assembledOutTime: 2,
              layout: { x: 0, y: 0, width: 100, height: 100 },
            },
          ],
          { shapes: [{ id: 's', shape: 'rect', inTime: 0, outTime: 2, layout: box, blur: 40 }] },
        ),
      )
      const f = await grabFrame(out, 30)
      expect(regionStats(f, inside).std).toBeLessThan(BLURRED)
      expect(regionStats(f, outsides.left).std).toBeGreaterThan(SHARP)
    })

    test('a blur stays inside its shape when the edit uses a font from fonts/', async ({ request }) => {
      // A font from fonts/ makes melt run without its Qt module (lib/fonts.js),
      // and mask_apply's default transition is in that module: without it the
      // blurred copy replaced the whole frame.
      const [family] = localFamilies()
      test.skip(!family, 'no font in fonts/')
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.checker, inTime: 0, outTime: 2 }], {
          shapes: [{ id: 's', shape: 'rect', inTime: 0, outTime: 2, layout: box, blur: 40 }],
          textOverlays: [
            {
              id: 't',
              text: 'HI',
              font: family,
              inTime: 0,
              outTime: 2,
              pos: { top: 85, size: 60, halign: 'left', margin: 0 },
            },
          ],
        }),
      )
      const f = await grabFrame(out, 30)
      expect(regionStats(f, inside).std, 'inside the shape').toBeLessThan(BLURRED)
      for (const side of ['right', 'top']) {
        expect(regionStats(f, outsides[side]).std, `${side} of the shape`).toBeGreaterThan(SHARP)
      }
    })

    test('a fill colours only inside its shape', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 2 }], {
          shapes: [{ id: 's', shape: 'rect', inTime: 0, outTime: 2, layout: box, color: '#0000ff', opacity: 1 }],
        }),
      )
      const [c, l, r] = await frameColors(out, [
        [50, 50],
        [10, 50],
        [90, 50],
      ])
      expect([c[30], l[30], r[30]]).toEqual(['blue', 'red', 'red'])
    })

    test('text over a blur stays sharp', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([{ id: 'm', source: src.red, inTime: 0, outTime: 2 }], {
          shapes: [
            {
              id: 's',
              shape: 'rect',
              inTime: 0,
              outTime: 2,
              layout: { x: 0, y: 0, width: 100, height: 100 },
              blur: 40,
            },
          ],
          textOverlays: [
            { id: 't', text: 'HELLO', inTime: 0, outTime: 2, pos: { top: 40, size: 120, halign: 'centre', margin: 0 } },
          ],
        }),
      )
      expect(regionStats(await grabFrame(out, 30), { x: 20, y: 38, width: 60, height: 20 }).white).toBeGreaterThan(0.02)
    })
  })
})
