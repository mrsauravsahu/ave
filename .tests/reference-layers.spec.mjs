import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, peakDb, renderEdit, runs, uploadVideo } from './fixtures/render.mjs'

// A reference layer shows a lower track in a box of its own, following that
// track's cuts, and a hidden track keeps its sound. Rendered with melt and read
// back from the output frames, then driven in the editor.

test.describe.configure({ mode: 'default' })

const RIGHT_HALF = { x: 50, y: 0, width: 50, height: 100 }
const LEFT = [25, 50]
const RIGHT = [75, 50]

const state = (clips, extra = {}) => ({
  clips,
  textOverlays: [],
  shapes: [],
  audioClips: [],
  showSubtitles: false,
  ...extra,
})
const reference = (from, to, target = 0, extra = {}) => ({
  id: 'ref',
  source: '',
  inTime: 0,
  outTime: to - from,
  track: 2,
  assembledInTime: from,
  assembledOutTime: to,
  reference: { track: target },
  layout: RIGHT_HALF,
  muted: true,
  ...extra,
})
const colours = (found) => runs(found).map((r) => [r.color, r.from, r.to])

test.describe('reference layers', () => {
  test.setTimeout(180000)
  let projectName
  const src = {}
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`
  const main = (id, source, inTime, outTime, extra = {}) => ({ id, source: src[source], inTime, outTime, ...extra })

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'reference')
    expect((await request.patch(`${api()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    for (const color of ['red', 'blue', 'yellow']) {
      src[color] = (
        await uploadVideo(request, projectName, await generateSolidColorVideo(color, 4), `${color}.mp4`)
      ).filename
    }
    src.toned = (
      await uploadVideo(request, projectName, await generateSolidColorVideo('green', 4, { tone: true }), 'toned.mp4')
    ).filename
  })

  test.afterAll(() => cleanupTestProject(projectName))

  test('it shows the hidden track in its own box, and follows a cut made there', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state([main('a', 'red', 0, 1), main('b', 'blue', 0, 1), reference(0, 2)], { hiddenTracks: [0] }),
    )
    const [left, right] = await frameColors(out, [LEFT, RIGHT])
    expect(colours(left)).toEqual([['black', 0, 59]])
    expect(colours(right)).toEqual([
      ['red', 0, 29],
      ['blue', 30, 59],
    ])

    // The same reference, untouched, over a differently cut main track.
    const recut = await renderEdit(
      request,
      projectName,
      state([main('a', 'yellow', 0, 0.5), main('b', 'red', 0, 1.5), reference(0, 2)], { hiddenTracks: [0] }),
    )
    const [, right2] = await frameColors(recut, [LEFT, RIGHT])
    expect(colours(right2)).toEqual([
      ['yellow', 0, 14],
      ['red', 15, 59],
    ])
  })

  test('without the hide switch, the track it shows is still there', async ({ request }) => {
    const out = await renderEdit(request, projectName, state([main('a', 'red', 0, 2), reference(0, 2)]))
    const [left, right] = await frameColors(out, [LEFT, RIGHT])
    expect(colours(left)).toEqual([['red', 0, 59]])
    expect(colours(right)).toEqual([['red', 0, 59]])
  })

  test('it only covers its own stretch of the timeline', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state([main('a', 'red', 0, 1), main('b', 'blue', 0, 1), reference(0.5, 1.5)], { hiddenTracks: [0] }),
    )
    const [, right] = await frameColors(out, [LEFT, RIGHT])
    expect(colours(right)).toEqual([
      ['black', 0, 14],
      ['red', 15, 29],
      ['blue', 30, 44],
      ['black', 45, 59],
    ])
  })

  test('it can show a layer, hidden or not, and sits above what is between', async ({ request }) => {
    const layer = {
      id: 'l',
      source: src.blue,
      inTime: 0,
      outTime: 2,
      track: 1,
      assembledInTime: 0,
      assembledOutTime: 2,
      layout: { x: 0, y: 0, width: 100, height: 100 },
    }
    const shown = await renderEdit(
      request,
      projectName,
      state([main('a', 'red', 0, 2), { ...layer, source: src.yellow, track: 1 }, reference(0, 2, 0)]),
    )
    const [left, right] = await frameColors(shown, [LEFT, RIGHT])
    expect(colours(left)).toEqual([['yellow', 0, 59]])
    expect(colours(right)).toEqual([['red', 0, 59]])

    const hidden = await renderEdit(
      request,
      projectName,
      state([main('a', 'red', 0, 2), layer, reference(0, 2, 1)], { hiddenTracks: [1] }),
    )
    const [left2, right2] = await frameColors(hidden, [LEFT, RIGHT])
    expect(colours(left2)).toEqual([['red', 0, 59]])
    expect(colours(right2)).toEqual([['blue', 0, 59]])
  })

  test('a hidden track keeps its sound; a reference is silent until asked', async ({ request }) => {
    const toned = main('a', 'toned', 0, 2)
    const hiddenOnly = await renderEdit(request, projectName, state([toned, reference(0, 2)], { hiddenTracks: [0] }))
    expect(await peakDb(hiddenOnly, 0.2, 1.5)).toBeGreaterThan(-30)

    // The source muted and the reference silent: nothing at all.
    const silent = await renderEdit(
      request,
      projectName,
      state([{ ...toned, muted: true }, reference(0, 2)], { hiddenTracks: [0] }),
    )
    expect(await peakDb(silent, 0.2, 1.5)).toBeLessThan(-60)

    // The source muted, the reference's sound on: the reference is what you hear.
    const heard = await renderEdit(
      request,
      projectName,
      state([{ ...toned, muted: true }, reference(0, 2, 0, { muted: false })], { hiddenTracks: [0] }),
    )
    expect(await peakDb(heard, 0.2, 1.5)).toBeGreaterThan(-30)

    // Any muted layer stays out of the sound, picture still drawn, hidden or not.
    const layer = {
      id: 'l',
      source: src.toned,
      inTime: 0,
      outTime: 2,
      track: 1,
      assembledInTime: 0,
      assembledOutTime: 2,
      layout: RIGHT_HALF,
      muted: true,
    }
    const quietMain = main('a', 'red', 0, 2)
    const mutedLayer = await renderEdit(request, projectName, state([quietMain, layer]))
    expect(await peakDb(mutedLayer, 0.2, 1.5)).toBeLessThan(-60)
    const [, right] = await frameColors(mutedLayer, [LEFT, RIGHT])
    expect(colours(right)).toEqual([['green', 0, 59]])

    // A hidden layer that is not muted is heard, with no picture.
    const hiddenLayer = await renderEdit(
      request,
      projectName,
      state([quietMain, { ...layer, muted: false }], { hiddenTracks: [1] }),
    )
    expect(await peakDb(hiddenLayer, 0.2, 1.5)).toBeGreaterThan(-30)
    const [, right2] = await frameColors(hiddenLayer, [LEFT, RIGHT])
    expect(colours(right2)).toEqual([['red', 0, 59]])
  })

  test('adding one asks which layer, and only layers with clips are offered', async ({ page, request }) => {
    const layer = {
      id: 'l',
      source: src.blue,
      inTime: 0,
      outTime: 2,
      track: 1,
      assembledInTime: 1,
      assembledOutTime: 3,
      layout: RIGHT_HALF,
    }
    expect(
      (
        await request.put(`${api()}/editor`, {
          data: state([main('a', 'red', 0, 4), layer, reference(0, 1, 0, { track: 3 })]),
        })
      ).ok(),
    ).toBeTruthy()
    const saved = async () => (await request.get(`${api()}/editor`)).json()

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.getByText('red.mp4').first()).toBeVisible()
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'Reference layer' }).click()
    const dialog = page.getByRole('dialog', { name: 'Choose a layer to reference' })
    // V1 and V2 have clips. The empty V3 and the reference on V4 are not offered.
    await expect(dialog.getByRole('button', { name: /^V\d/ })).toHaveText([/V1\s*red\.mp4/, /V2\s*blue\.mp4/])

    // Cancelling adds nothing.
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect((await saved()).clips.filter((c) => c.reference)).toHaveLength(1)

    // Choosing V2 points it there, over V2's stretch of the timeline.
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'Reference layer' }).click()
    await dialog.getByRole('button', { name: /^V2/ }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByLabel('Video layer this reference shows')).toHaveValue('1')
    await expect.poll(async () => (await saved()).clips.filter((c) => c.reference).length).toBe(2)
    const added = (await saved()).clips.filter((c) => c.reference).at(-1)
    expect(added).toMatchObject({ reference: { track: 1 }, assembledInTime: 1, assembledOutTime: 3, track: 4 })
  })

  test('a reference can be cut at the needle, and each half follows the layer', async ({ page, request }) => {
    const box = { x: 70, y: 5, width: 25, height: 25 }
    expect(
      (
        await request.put(`${api()}/editor`, {
          data: state([
            main('a', 'red', 0, 2),
            main('b', 'blue', 0, 2),
            reference(0, 4, 0, { id: 'cut-me', layout: box }),
          ]),
        })
      ).ok(),
    ).toBeTruthy()
    const saved = async () => (await request.get(`${api()}/editor`)).json()
    const refs = async () => (await saved()).clips.filter((c) => c.reference)

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await page.locator('[data-sel-key="clip:cut-me"]').click({ position: { x: 6, y: 12 } })
    const split = page.getByRole('button', { name: /^Split/ }).first()

    // At the very start of the block there is nothing to cut.
    await expect(split).toBeDisabled()

    const ruler = page.locator('[data-testid="ruler"]')
    const width = (await ruler.boundingBox()).width
    await ruler.click({ position: { x: (width * 3) / 4, y: 5 } })
    await expect(split).toBeEnabled()
    await split.click()

    await expect.poll(async () => (await refs()).length).toBe(2)
    const [first, second] = await refs()
    expect(first.assembledInTime).toBe(0)
    expect(first.assembledOutTime).toBeCloseTo(3, 1)
    expect(second.assembledInTime).toBe(first.assembledOutTime)
    expect(second.assembledOutTime).toBe(4)
    for (const half of [first, second]) {
      expect(half).toMatchObject({ reference: { track: 0 }, track: 2, layout: box, muted: true, inTime: 0 })
      expect(half.outTime).toBeCloseTo(half.assembledOutTime - half.assembledInTime, 3)
    }
    expect(first.id).not.toBe(second.id)
    // The main track was not cut.
    expect((await saved()).clips.filter((c) => !c.reference).map((c) => c.id)).toEqual(['a', 'b'])
  })

  test('a cut reference leaves a gap where a half is removed, in the render', async ({ request }) => {
    const out = await renderEdit(
      request,
      projectName,
      state(
        [
          main('a', 'red', 0, 1),
          main('b', 'blue', 0, 1),
          reference(0, 0.5, 0, { id: 'one' }),
          reference(1.5, 2, 0, { id: 'two' }),
        ],
        { hiddenTracks: [0] },
      ),
    )
    const [, right] = await frameColors(out, [LEFT, RIGHT])
    expect(colours(right)).toEqual([
      ['red', 0, 14],
      ['black', 15, 44],
      ['blue', 45, 59],
    ])
  })

  test('added in the editor: it follows cuts, hides, trims and survives a reload', async ({ page, request }) => {
    expect(
      (
        await request.put(`${api()}/editor`, {
          data: state([main('a', 'red', 0, 2), main('b', 'blue', 0, 2)]),
        })
      ).ok(),
    ).toBeTruthy()
    const saved = async () => (await request.get(`${api()}/editor`)).json()

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.getByText('red.mp4').first()).toBeVisible()
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'Reference layer' }).click()
    await page.getByRole('dialog', { name: 'Choose a layer to reference' }).getByRole('button', { name: /V1/ }).click()

    // It starts on a new track over the whole of the main track, silent.
    await expect(page.getByText('Reference: V1')).toBeVisible()
    await expect(page.getByLabel('Video layer this reference shows')).toHaveValue('0')
    await expect.poll(async () => (await saved()).clips.find((c) => c.reference)?.assembledOutTime).toBe(4)
    expect((await saved()).clips.find((c) => c.reference).muted).toBe(true)

    // The clip bar's mute button is what turns its sound on, and only its.
    await page.getByTitle('Unmute this clip').click()
    await expect.poll(async () => (await saved()).clips.find((c) => c.reference).muted).toBe(false)
    expect((await saved()).clips.filter((c) => !c.reference).some((c) => c.muted)).toBe(false)
    await page.getByTitle('Mute this clip').click()
    await expect.poll(async () => (await saved()).clips.find((c) => c.reference).muted).toBe(true)

    // In the preview it plays the main track's source for the moment on screen.
    const layerVideo = page.getByRole('button', { name: 'Overlay video layer track 1' }).locator('video')
    await expect(layerVideo).toHaveAttribute('src', /red\.mp4/)
    await page.locator('[data-testid="ruler"]').click({ position: { x: 3, y: 5 } })

    // The eye hides the main track's picture and is kept.
    const main0 = page.getByRole('button', { name: 'Main video layer' })
    await expect(main0).toBeVisible()
    await page.getByRole('button', { name: 'Hide video layer 1' }).click()
    await expect(main0).toBeHidden()
    await expect(layerVideo).toBeVisible()
    await expect.poll(async () => (await saved()).hiddenTracks).toEqual([0])

    // Dragging its in grabber moves its start on the timeline. The grabbers
    // belong to the selection and sit just outside the block's own edges, so the
    // block is picked first and the press lands left of where it starts.
    const block = page.locator('[data-sel-key^="clip:ref-"]')
    await block.click()
    const box = await block.boundingBox()
    const grab = block.locator('[data-trim="in"]')
    await grab.scrollIntoViewIfNeeded()
    const gb = await grab.boundingBox()
    const gx = gb.x + gb.width / 2,
      gy = gb.y + gb.height / 2
    await page.mouse.move(gx, gy)
    await page.mouse.down()
    await page.mouse.move(gx + box.width / 4, gy, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await saved()).clips.find((c) => c.reference).assembledInTime).toBeGreaterThan(0.5)
    const trimmed = (await saved()).clips.find((c) => c.reference)
    expect(trimmed.assembledOutTime).toBe(4)
    expect(trimmed.outTime - trimmed.inTime).toBeCloseTo(trimmed.assembledOutTime - trimmed.assembledInTime, 3)

    await page.reload()
    await expect(page.getByText('Reference: V1')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Show video layer 1' })).toBeVisible()
  })
})
