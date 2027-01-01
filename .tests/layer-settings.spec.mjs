import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// "Apply to V1" in the clip sheet: the open tab's setting goes to every clip on the
// layer, with a warning first when a clip has one of its own.

test.describe('apply a setting to the layer', () => {
  test.setTimeout(90000)
  let projectName, source
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'layersettings')
    expect((await request.patch(`${api()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    source = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 4), 'red.mp4')).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const layer = (id, at, extra = {}) => ({
    id,
    source,
    inTime: 0,
    outTime: 1,
    track: 1,
    assembledInTime: at,
    assembledOutTime: at + 1,
    layout: { x: 10, y: 10, width: 40, height: 40 },
    ...extra,
  })
  const open = async (page, request, clips, id, tab) => {
    const data = { clips, textOverlays: [], shapes: [], audioClips: [], showSubtitles: false }
    expect((await request.put(`${api()}/editor`, { data })).ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await page.locator(`[data-sel-key="clip:${id}"]`).first().click()
    await page.getByTitle('Place, scale and rotate this clip').click()
    const sheet = page.getByRole('dialog', { name: 'Clip settings' })
    await sheet.getByRole('button', { name: tab, exact: true }).click()
    return sheet
  }
  const saved = async (request, pick) => (await (await request.get(`${api()}/editor`)).json()).clips.map(pick)

  test('rotation warns before it replaces a clip’s own, and undoes', async ({ page, request }) => {
    const main = (id, extra = {}) => ({ id, source, inTime: 0, outTime: 1, ...extra })
    const clips = [main('a', { rotate: 20 }), main('b'), main('c', { rotate: 5 }), layer('top', 0)]
    const sheet = await open(page, request, clips, 'a', 'Rotation')
    const apply = sheet.getByRole('button', { name: 'Apply to V1 (2)' })
    await apply.click()
    const warning = page.getByRole('dialog', { name: /Apply this rotation to all of V1/ })
    await expect(warning).toContainText('1 clip on this layer has its own rotation')
    await page.waitForTimeout(400)
    await page.screenshot({ path: '.tests/results/layer-settings-warning.png' })
    await warning.getByRole('button', { name: 'Cancel' }).click()
    await apply.click()
    await warning.getByRole('button', { name: 'Replace and apply' }).click()
    await expect(sheet.getByRole('button', { name: 'Same on V1' })).toBeDisabled()
    const rotations = () => saved(request, (c) => c.rotate ?? 0)
    await expect.poll(rotations).toEqual([20, 20, 20, 0])
    await sheet.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Undo' }).first().click()
    await expect.poll(rotations).toEqual([20, 0, 5, 0])
  })

  test('scaling a layer keeps the shape of its box', async ({ page, request }) => {
    const box = { x: 0, y: 0, width: 100, height: 57.8 }
    const clips = [{ id: 'm', source, inTime: 0, outTime: 3 }, layer('a', 0, { layout: box })]
    const sheet = await open(page, request, clips, 'a', 'Scale')
    const scale = sheet.getByRole('slider', { name: 'Scale' })
    for (let i = 0; i < 4; i++) await scale.press('Shift+ArrowLeft')
    const layout = () => saved(request, (c) => c.layout).then(([, a]) => a)
    await expect.poll(async () => (await layout()).width).toBeCloseTo(60, 1)
    const small = await layout()
    expect(small.height).toBeCloseTo(34.68, 1)
    expect(small.y + small.height / 2).toBeCloseTo(28.9, 1)
    for (let i = 0; i < 4; i++) await scale.press('Shift+ArrowRight')
    await expect.poll(async () => (await layout()).width).toBeCloseTo(100, 1)
    expect((await layout()).height).toBeCloseTo(57.8, 1)
  })

  test('applying a scale to the layer keeps the shape of each box', async ({ page, request }) => {
    const wide = layer('a', 0, { layout: { x: 0, y: 20, width: 60, height: 20 } })
    const tall = layer('b', 1.5, { layout: { x: 30, y: 10, width: 30, height: 40 } })
    const clips = [{ id: 'm', source, inTime: 0, outTime: 3 }, wide, tall]
    const sheet = await open(page, request, clips, 'a', 'Scale')
    await sheet.getByRole('button', { name: 'Apply to V2 (1)' }).click()
    await page.getByRole('button', { name: 'Replace and apply' }).click()
    await expect(sheet.getByRole('button', { name: 'Same on V2' })).toBeDisabled()
    await expect
      .poll(() => saved(request, (c) => c.layout).then((l) => l.slice(1)))
      .toEqual([wide.layout, { x: 15, y: -10, width: 60, height: 80 }])
  })

  test('a crop on a layer refits every clip’s box, with no warning when none is cropped', async ({ page, request }) => {
    const main = { id: 'm', source, inTime: 0, outTime: 3 }
    const clips = [main, layer('a', 0), layer('b', 1.5, { layout: { x: 50, y: 50, width: 40, height: 40 } })]
    const sheet = await open(page, request, clips, 'a', 'Crop')
    await sheet.getByRole('button', { name: '1:1', exact: true }).click()
    await page.screenshot({ path: '.tests/results/layer-settings-crop.png' })
    await sheet.getByRole('button', { name: 'Apply to V2 (1)' }).click()
    await expect
      .poll(() => saved(request, (c) => (c.filters ?? []).map((f) => f.aspectRatio)))
      .toEqual([[], ['1:1'], ['1:1']])
    const [, a, b] = await saved(request, (c) => c.layout)
    expect(b.width).toBeCloseTo(a.width, 1)
    expect(b.height).toBeCloseTo(a.height, 1)
    expect(b.x - a.x).toBeCloseTo(40, 1)
    expect(b.width).toBeLessThan(40)
  })
})
