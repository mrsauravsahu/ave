import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo, renderEdit, frameColors } from './fixtures/render.mjs'

// Cut out silences: the pauses of a whole video layer, found from the word
// timings of its subtitles, move to a new layer above at the same moment. Layers
// can be named, and a name stays with its layer.

test.describe.configure({ mode: 'default' })

// Words at 1-2 s and 4-5 s of an 8 s clip.
const SRT = '1\n00:00:01,000 --> 00:00:02,000\nhello\n\n2\n00:00:04,000 --> 00:00:05,000\nthere\n'

test.describe('cut out silences and layer names', () => {
  test.setTimeout(150000)
  let projectName
  const src = {}
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'silences')
    for (const color of ['red', 'blue', 'green']) {
      src[color] = (
        await uploadVideo(request, projectName, await generateSolidColorVideo(color, 8), `${color}.mp4`)
      ).filename
    }
    expect(
      (await request.put(`${api()}/srt/${encodeURIComponent(src.red)}`, { data: { content: SRT } })).ok(),
    ).toBeTruthy()
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const editor = async (request) => (await request.get(`${api()}/editor`)).json()
  async function open(page, request, clips, extra = {}) {
    expect(
      (
        await request.put(`${api()}/editor`, {
          data: { clips, textOverlays: [], audioClips: [], showSubtitles: false, ...extra },
        })
      ).ok(),
    ).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator(`[data-sel-key="clip:${clips[0].id}"]`)).toBeVisible()
    await page.waitForLoadState('networkidle')
  }
  const layerButton = (page, n) => page.getByRole('button', { name: `Video layer ${n} options` })
  const chip = (page, key) => page.locator(`[data-layer-name="${key}"]`)

  test('V1: the silences go to a new layer above, layers over it move up, and the picture is unbroken', async ({
    page,
    request,
  }) => {
    const pip = {
      id: 'pip',
      source: src.blue,
      inTime: 0,
      outTime: 8,
      track: 1,
      assembledInTime: 0,
      assembledOutTime: 8,
      layout: { x: 0, y: 0, width: 30, height: 30 },
      muted: true,
    }
    await open(page, request, [{ id: 'a', source: src.red, inTime: 0, outTime: 8 }, pip], {
      layerNames: { 'video:0': 'Talk', 'video:1': 'Webcam' },
    })
    await layerButton(page, 1).click()
    await page.getByRole('button', { name: 'Cut out silences' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('3 silences')
    await dialog.getByRole('button', { name: 'Cut out silences' }).click()
    await expect(dialog).toBeHidden()
    await expect(chip(page, 'video:0')).toHaveText('Talk')
    await expect(chip(page, 'video:1')).toHaveText('Talk silences')
    await expect(chip(page, 'video:2')).toHaveText('Webcam')
    await expect(page.locator('[data-track="1"] [data-clip-id]')).toHaveCount(3)
    await expect(page.locator('[data-track="0"] [data-clip-id]')).toHaveCount(2)
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/cut.png` })

    await expect.poll(async () => (await editor(request)).clips.length).toBe(6)
    const state = await editor(request)
    expect(state.clips.find((c) => c.id === 'pip').track).toBe(2)
    // Every frame still shows the footage it showed before: no black at a cut.
    const file = await renderEdit(request, projectName, state)
    const [main, corner] = await frameColors(file, [
      [60, 60],
      [10, 10],
    ])
    expect(main.length).toBeGreaterThan(200)
    expect(new Set(main)).toEqual(new Set(['red']))
    expect(new Set(corner)).toEqual(new Set(['blue']))

    // One undo puts the clip and the names back.
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('[data-track="0"] [data-clip-id]')).toHaveCount(1)
    await expect(chip(page, 'video:1')).toHaveText('Webcam')
  })

  test('a source with no subtitles asks for them first, then cuts', async ({ page, request }) => {
    let asked = null
    await page.route('**/subtitles', async (route) => {
      asked = route.request().postDataJSON()
      await request.put(`${api()}/srt/${encodeURIComponent(src.green)}`, { data: { content: SRT } })
      await route.fulfill({ json: { started: true } })
    })
    await open(page, request, [
      { id: 'a', source: src.red, inTime: 0, outTime: 8 },
      {
        id: 'l',
        source: src.green,
        inTime: 0,
        outTime: 8,
        track: 1,
        assembledInTime: 0,
        assembledOutTime: 8,
        layout: { x: 50, y: 0, width: 50, height: 50 },
      },
    ])
    await page.locator('[data-clip-id="l"]').click()
    await page.getByRole('button', { name: 'Cut out silences' }).click() // the tool rail
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Create subtitles first')
    await expect(dialog).toContainText(src.green)
    await expect(dialog.getByRole('button', { name: 'Cut out silences' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Create subtitles' }).click()
    await expect(dialog).toContainText('3 silences')
    expect(asked.file).toBe(src.green)
    await dialog.getByRole('button', { name: 'Cut out silences' }).click()
    await expect(page.locator('[data-track="2"] [data-clip-id]')).toHaveCount(3)
    await expect(page.locator('[data-track="1"] [data-clip-id]')).toHaveCount(2)
    await expect(page.locator('[data-clip-id="a"]')).toHaveCount(1)
  })

  test('a layer is named from its number, and the name survives a reload', async ({ page, request }) => {
    await open(page, request, [{ id: 'a', source: src.red, inTime: 0, outTime: 8 }], {
      textOverlays: [{ id: 't', text: 'hi', inTime: 0, outTime: 8 }],
    })
    await layerButton(page, 1).click()
    await page.getByLabel('Name').fill('Ride')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Text layer 1 options' }).click()
    await page.getByLabel('Name').fill('Hooks')
    await page.getByRole('button', { name: 'Done' }).click()
    await expect.poll(async () => (await editor(request)).layerNames).toEqual({ 'video:0': 'Ride', 'text:0': 'Hooks' })
    page.on('dialog', (d) => d.accept()) // unsaved changes: leave
    await page.reload()
    await expect(chip(page, 'video:0')).toHaveText('Ride')
    await expect(chip(page, 'text:0')).toHaveText('Hooks')
    if (process.env.SHOT_DIR) {
      await page.setViewportSize({ width: 390, height: 844 })
      await layerButton(page, 1).click()
      await page.screenshot({ path: `${process.env.SHOT_DIR}/phone.png` })
      await page.getByRole('button', { name: 'Cut out silences' }).click()
      await page.screenshot({ path: `${process.env.SHOT_DIR}/phone2.png` })
    }
  })
})
