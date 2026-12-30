import { test, expect } from '@playwright/test'
import { execFileSync } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, renderEdit, uploadVideo } from './fixtures/render.mjs'

// The content container: a 4:3 box in a 9:16 file that no zoom or crop changes.
// The footage is 16:9 in four coloured quarters, so what shows says where the
// window is.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 900 } })

test.describe('content container and zoom', () => {
  test.setTimeout(180000)
  let projectName, source, dir
  const base = () => `/api/projects/${encodeURIComponent(projectName)}`
  const state = (clip = {}, aspectRatio = '4:3-in-9:16') => ({
    clips: [{ id: 'c1', source, inTime: 0, outTime: 2, track: 0, ...clip }],
    textOverlays: [],
    audioClips: [],
    shapes: [],
    showSubtitles: false,
    aspectRatio,
  })
  const put = async (request, clip) => {
    expect((await request.patch(`${base()}/aspect`, { data: { aspect: '4:3-in-9:16' } })).ok()).toBeTruthy()
    expect((await request.put(`${base()}/editor`, { data: state(clip) })).ok()).toBeTruthy()
  }
  const saved = async (request) => (await (await request.get(`${base()}/editor`)).json()).clips[0]

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'container')
    dir = mkdtempSync(path.join(tmpdir(), 'ave-quarters-'))
    const file = path.join(dir, 'q.mp4')
    const box = (x, y, c) => `drawbox=x=${x}:y=${y}:w=640:h=360:color=${c}:t=fill`
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=1280x720:d=2:r=30',
      '-vf',
      [box(0, 0, '0xff0000'), box(640, 0, '0x008000'), box(0, 360, '0x0000ff'), box(640, 360, '0xffff00')].join(','),
      '-pix_fmt',
      'yuv420p',
      file,
    ])
    source = (await uploadVideo(request, projectName, file, 'q.mp4')).filename
  })
  test.afterAll(async () => {
    rmSync(dir, { recursive: true, force: true })
    await cleanupTestProject(projectName)
  })

  // Down the middle-left and middle-right of the frame: the bars, then the container
  // (29% to 71% of the height), near its edges and corners.
  const POINTS = [
    [50, 15],
    [50, 85],
    [4, 32],
    [96, 32],
    [4, 68],
    [96, 68],
  ]
  const render = async (request, clip, aspect) => {
    const colors = await frameColors(await renderEdit(request, projectName, state(clip, aspect)), POINTS)
    return colors.map((c) => c[Math.floor(c.length / 2)])
  }
  const BARS = ['black', 'black']

  test('the render: zoom and any crop fill the same 4:3 box', async ({ request }) => {
    expect(await render(request, {})).toEqual([...BARS, 'red', 'green', 'blue', 'yellow'])
    // Zoomed 2x into the top left: only red shows, in the whole container and nowhere else.
    expect(await render(request, { zoom: { scale: 2, x: -1, y: -1 } })).toEqual([...BARS, 'red', 'red', 'red', 'red'])
    expect(await render(request, { zoom: { scale: 3, x: 1, y: 1 } })).toEqual([
      ...BARS,
      'yellow',
      'yellow',
      'yellow',
      'yellow',
    ])
    // Crops of other shapes leave no bars inside it.
    for (const aspectRatio of ['16:9', '9:16'])
      expect(
        await render(request, { filters: [{ type: 'crop', aspectRatio, stretch: false, offsetX: 0, offsetY: 0 }] }),
      ).toEqual([...BARS, 'red', 'green', 'blue', 'yellow'])
  })

  test('the render: zoom works with the container the same as the aspect ratio, and on a layer', async ({
    request,
  }) => {
    expect(await render(request, { zoom: { scale: 2, x: -1, y: -1 } }, '9:16')).toEqual(Array(6).fill('red'))
    const st = state({}, '9:16')
    st.clips.push({
      id: 'l',
      source,
      inTime: 0,
      outTime: 2,
      track: 1,
      assembledInTime: 0,
      assembledOutTime: 2,
      layout: { x: 25, y: 40, width: 50, height: 20 },
      zoom: { scale: 2, x: 1, y: 1 },
    })
    const colors = await frameColors(await renderEdit(request, projectName, st), [
      [28, 42],
      [72, 58],
      [28, 58],
      [72, 42],
    ])
    expect(colors.map((c) => c[10])).toEqual(Array(4).fill('yellow'))
  })

  const picture = (page) => page.locator('[aria-label="Main video layer"]')
  /** The colours at the corners of the container on screen. */
  const onScreen = async (page) => {
    const b = await picture(page).boundingBox()
    const out = []
    for (const [fx, fy] of [
      [0.06, 0.08],
      [0.94, 0.08],
      [0.06, 0.92],
      [0.94, 0.92],
    ]) {
      const png = path.join(dir, `p${out.length}.png`)
      await page.screenshot({
        path: png,
        clip: { x: Math.round(b.x + b.width * fx), y: Math.round(b.y + b.height * fy), width: 4, height: 4 },
      })
      const [r, g, bl] = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        png,
        '-vf',
        'scale=1:1,format=rgb24',
        '-f',
        'rawvideo',
        '-',
      ])
      out.push(r > 150 && g > 150 ? 'yellow' : r > 150 ? 'red' : bl > 150 ? 'blue' : g > 80 ? 'green' : 'black')
    }
    return out
  }

  test('the preview: zoom and drag change the picture, never the container', async ({ page, request }) => {
    await put(request, {})
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    // The first page of a run waits for Vite to compile the editor.
    await expect(picture(page)).toBeVisible({ timeout: 60000 })
    await expect.poll(() => onScreen(page)).toEqual(['red', 'green', 'blue', 'yellow'])
    const before = await picture(page).boundingBox()
    expect(before.width / before.height).toBeCloseTo(4 / 3, 1)

    await page.locator('[data-sel-key="clip:c1"]').first().click()
    await page.getByTitle('Place, scale and rotate this clip').click()
    const dlg = page.getByRole('dialog', { name: 'Clip settings' })
    await expect(dlg.getByRole('button', { name: 'Zoom', exact: true })).toBeVisible()
    await expect(dlg.getByRole('button', { name: 'Scale', exact: true })).toHaveCount(0)
    await expect(dlg.getByRole('button', { name: 'Position', exact: true })).toHaveCount(0)
    await page.screenshot({ path: '.tests/results/container-zoom-tab.png' })

    await put(request, { zoom: { scale: 2.5, x: 0, y: 0 } })
    await page.goto('about:blank')
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect.poll(() => onScreen(page)).toEqual(['red', 'green', 'blue', 'yellow'])
    await page.locator('[data-sel-key="clip:c1"]').first().click()
    const b = await picture(page).boundingBox()
    expect(b).toEqual(before)
    // Dragging the picture down and right shows its top left: red alone.
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width * 3, b.y + b.height * 3, { steps: 6 })
    await page.mouse.up()
    await expect.poll(() => onScreen(page)).toEqual(['red', 'red', 'red', 'red'])
    expect(await picture(page).boundingBox()).toEqual(before)
    await page.screenshot({ path: '.tests/results/container-zoomed.png' })
    await expect.poll(async () => (await saved(request)).zoom, { timeout: 15000 }).toEqual({ scale: 2.5, x: -1, y: -1 })
    expect((await saved(request)).layout).toBeUndefined()
  })

  test('a 16:9 crop fills the container in the preview too', async ({ page, request }) => {
    await put(request, { filters: [{ type: 'crop', aspectRatio: '16:9', stretch: false, offsetX: 0, offsetY: 0 }] })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect
      .poll(async () => {
        const b = await picture(page).boundingBox()
        return Math.abs(b.width / b.height - 4 / 3) < 0.03
      })
      .toBe(true)
    await expect.poll(() => onScreen(page)).toEqual(['red', 'green', 'blue', 'yellow'])
  })

  test('the edit settings show an old combined ratio as its two parts, and set them apart', async ({
    page,
    request,
  }) => {
    await put(request, {})
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await page.getByRole('button', { name: 'Edit settings' }).first().click()
    const dlg = page.getByRole('dialog', { name: 'Edit settings' })
    const container = dlg.getByRole('group', { name: 'Content container' })
    await expect(dlg.getByRole('button', { name: '9:16', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(container.getByRole('button', { name: '4:3', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: '.tests/results/container-settings.png' })
    await container.getByRole('button', { name: '1:1', exact: true }).click()
    await expect
      .poll(async () => {
        const b = await picture(page).boundingBox()
        return Math.abs(b.width / b.height - 1) < 0.03
      })
      .toBe(true)
    await container.getByRole('button', { name: 'Same as aspect ratio' }).click()
    await expect
      .poll(async () => {
        const b = await picture(page).boundingBox()
        return Math.abs(b.width / b.height - 9 / 16) < 0.03
      })
      .toBe(true)
    await dlg.getByRole('button', { name: '16:9', exact: true }).first().click()
    await expect(container).toHaveCount(0)
  })
})
