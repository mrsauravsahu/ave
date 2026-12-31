import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, renderEdit, uploadVideo } from './fixtures/render.mjs'

// A whole video layer graded at once (`layerGrades`): the render applies it to every
// clip on the layer, and the editor warns before it removes the clips' own grades.

test.describe.configure({ mode: 'serial' })

const GREY = { type: 'color', saturation: -100 }
const RIGHT_HALF = { x: 50, y: 0, width: 50, height: 100 }
const isGrey = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 12

test.describe('layer grade', () => {
  test.setTimeout(180000)
  let projectName, source
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`
  const state = (clips, extra = {}) => ({
    clips,
    textOverlays: [],
    shapes: [],
    audioClips: [],
    showSubtitles: false,
    ...extra,
  })
  const main = (id, extra = {}) => ({ id, source, inTime: 0, outTime: 1, ...extra })
  const onTop = (extra = {}) => ({
    ...main('top', { outTime: 2 }),
    track: 1,
    assembledInTime: 0,
    assembledOutTime: 2,
    layout: RIGHT_HALF,
    ...extra,
  })

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'layergrade')
    expect((await request.patch(`${api()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    source = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 4), 'red.mp4')).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))

  /** [left, right] as grey or not, in the first and second second. */
  const look = async (request, edit) => {
    const file = await renderEdit(request, projectName, edit)
    const found = await frameColors(
      file,
      [
        [25, 50],
        [75, 50],
      ],
      { raw: true },
    )
    return found.map((frames) => [isGrey(frames[15]), isGrey(frames[45])])
  }

  test('the render grades every clip on the layer, and no other layer', async ({ request }) => {
    const clips = [main('a'), main('b'), onTop()]
    expect(await look(request, state(clips, { layerGrades: { 0: [GREY] } }))).toEqual([
      [true, true],
      [false, false],
    ])
    expect(await look(request, state(clips, { layerGrades: { 1: [GREY] } }))).toEqual([
      [false, false],
      [true, true],
    ])
  })

  test("a clip's own grade wins, and a reference shows its layer's grade", async ({ request }) => {
    const own = { filters: [{ type: 'color', exposure: -5 }] }
    const reference = onTop({ source: '', reference: { track: 0 }, muted: true })
    expect(await look(request, state([main('a'), main('b', own), reference], { layerGrades: { 0: [GREY] } }))).toEqual([
      [true, false],
      [true, false],
    ])
  })

  test('grading a layer warns, removes the clip grades only on yes, and undoes', async ({ page, request }) => {
    const crop = { type: 'crop', aspectRatio: '1:1' }
    const before = [main('a', { filters: [crop, { type: 'color', tint: 40 }] }), main('b')]
    expect((await request.put(`${api()}/editor`, { data: state(before) })).ok()).toBeTruthy()
    const saved = async () => {
      const s = await (await request.get(`${api()}/editor`)).json()
      return { types: s.clips.map((c) => (c.filters ?? []).map((f) => f.type)), grades: s.layerGrades }
    }

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-sel-key="clip:a"]').first()).toBeVisible()
    const openPanel = () =>
      page
        .getByRole('button', { name: /^Video layer 1/ })
        .first()
        .click()
    await openPanel()
    await page.getByRole('button', { name: 'Grade layer' }).click()
    const warning = page.getByRole('dialog', { name: /^Grade all of V1/ })
    await expect(warning).toContainText('1 clip on this layer has its own filter or adjustments')
    await page.screenshot({ path: '.tests/results/layer-grade-warning.png' })
    await warning.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForTimeout(1500)
    expect((await saved()).types).toEqual([['crop', 'color'], []])

    await openPanel()
    await page.getByRole('button', { name: 'Grade layer' }).click()
    await warning.getByRole('button', { name: 'Remove and grade layer' }).click()
    const sheet = page.getByRole('dialog', { name: 'Layer grade' })
    await sheet.getByRole('button', { name: 'Adjust', exact: true }).click()
    await sheet.getByRole('button', { name: 'Saturation' }).click()
    const slider = sheet.getByRole('slider', { name: 'Saturation' })
    await slider.focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(saved).toEqual({ types: [['crop'], []], grades: { 0: [{ type: 'color', saturation: -2 }] } })
    await page.screenshot({ path: '.tests/results/layer-grade-sheet.png' })

    // No clip has a grade of its own now, so there is nothing to warn about.
    await sheet.getByRole('button', { name: 'Done' }).click()
    await openPanel()
    await page.getByRole('button', { name: 'Grade layer' }).click()
    await expect(sheet).toBeVisible()
    await expect(warning).toBeHidden()
    await sheet.getByRole('button', { name: 'Done' }).click()

    const undo = page.getByRole('button', { name: 'Undo' }).first()
    while (await undo.isEnabled()) await undo.click()
    await expect.poll(saved).toEqual({ types: [['crop', 'color'], []], grades: undefined })
  })
})
