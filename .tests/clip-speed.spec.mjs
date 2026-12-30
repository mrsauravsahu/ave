import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// A clip's speed changes how long it takes on the timeline, not which footage it
// plays: later main-track clips follow it, cuts keep the speed, and the preview
// plays the video at that rate.

test.describe.configure({ mode: 'serial' })

test.describe('clip speed', () => {
  test.setTimeout(60000)
  let projectName
  let source
  const url = () => `/api/projects/${encodeURIComponent(projectName)}/editor`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'clipspeed')
    const file = await generateSolidColorVideo('green', 4)
    const up = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: { video: { name: 'g.mp4', mimeType: 'video/mp4', buffer: await readFile(file) } },
    })
    source = (await up.json()).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))

  async function open(page, request, clips) {
    const put = await request.put(url(), { data: { clips, textOverlays: [], audioClips: [], showSubtitles: false } })
    expect(put.ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c1"]')).toBeVisible({ timeout: 15000 })
  }
  const saved = async (request) => (await (await request.get(url())).json()).clips
  const total = (page) => page.getByTestId('timecode').getByText(/^\//)

  test('picking a speed shortens the clip and pulls the next one in; 1x puts it back', async ({ page, request }) => {
    await open(page, request, [
      { id: 'c1', source, inTime: 0, outTime: 4, track: 0 },
      { id: 'c2', source, inTime: 0, outTime: 4, track: 0 },
    ])
    await expect(total(page)).toHaveText('/ 00:08:00')
    await page.locator('[data-clip-id="c1"]').click()
    await page.getByTitle('Play this clip faster or slower').click()
    await page.getByRole('button', { name: '2x', exact: true }).click()
    await expect(total(page)).toHaveText('/ 00:06:00')
    await expect(page.locator('[data-clip-id="c1"]')).toContainText('2x')
    await expect
      .poll(async () => (await saved(request))[0], { timeout: 15000 })
      .toMatchObject({ inTime: 0, outTime: 4, speed: 2 })
    await page.getByRole('button', { name: '1x', exact: true }).click()
    await expect(total(page)).toHaveText('/ 00:08:00')
    await expect.poll(async () => (await saved(request))[0].speed, { timeout: 15000 }).toBeUndefined()
  })

  test('the slider sets a speed between the presets, on a layer too', async ({ page, request }) => {
    await open(page, request, [
      { id: 'c2', source, inTime: 0, outTime: 4, track: 0 },
      { id: 'c1', source, inTime: 0, outTime: 2, track: 1, assembledInTime: 0, assembledOutTime: 2 },
    ])
    await page.locator('[data-clip-id="c1"]').click()
    await page.getByTitle('Play this clip faster or slower').click()
    await page.getByRole('slider', { name: 'Speed' }).fill('0.8')
    await expect
      .poll(async () => (await saved(request)).find((c) => c.id === 'c1'), { timeout: 15000 })
      .toMatchObject({ speed: 0.8, assembledInTime: 0, assembledOutTime: 2.5 })
  })

  test('a cut splits the footage at the right moment and both halves keep the speed', async ({ page, request }) => {
    await open(page, request, [{ id: 'c1', source, inTime: 0, outTime: 4, speed: 2, track: 0 }])
    await expect(total(page)).toHaveText('/ 00:02:00')
    await page.locator('[data-clip-id="c1"]').click()
    await page.getByTitle(/Go to a time or frame/).click()
    await page.getByLabel('Go to time or frame').fill('00:00:15')
    await page.keyboard.press('Enter')
    await page.getByTitle('Split at the needle').click()
    await expect
      .poll(
        async () =>
          (await saved(request)).map((c) => [c.inTime, c.outTime, c.speed].map((n) => Math.round(n * 10) / 10)),
        { timeout: 15000 },
      )
      .toEqual([
        [0, 1, 2],
        [1, 4, 2],
      ])
  })

  test('trimming stops at the end of the footage', async ({ page, request }) => {
    await open(page, request, [
      { id: 'c1', source, inTime: 0, outTime: 2, speed: 2, track: 0 },
      { id: 'c2', source, inTime: 0, outTime: 4, track: 0 },
    ])
    const box = page.locator('[data-clip-id="c1"]')
    await box.click()
    const h = await box.locator('[data-trim="out"]').boundingBox()
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(h.x + 2000, h.y + h.height / 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(async () => (await saved(request))[0].outTime, { timeout: 15000 }).toBeCloseTo(4, 1)
    await expect(total(page)).toHaveText('/ 00:06:00')
  })

  test('the preview plays at the clip speed', async ({ page, request }) => {
    await open(page, request, [{ id: 'c1', source, inTime: 0, outTime: 4, speed: 0.5, track: 0 }])
    const video = page.getByLabel('Main video layer').locator('video')
    await expect.poll(() => video.evaluate((v) => v.readyState)).toBeGreaterThan(1)
    await page.keyboard.press('Space')
    await expect.poll(() => video.evaluate((v) => v.playbackRate)).toBe(0.5)
    await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(0.5)
    // The clock counts timeline seconds: twice the source seconds played.
    await page.keyboard.press('Space')
    const at = await video.evaluate((v) => v.currentTime)
    const [, s, f] = (await page.getByTestId('timecode').locator('button').innerText()).split(':').map(Number)
    expect(Math.abs(s + f / 30 - at * 2)).toBeLessThan(0.7)
  })

  test('subtitles open from the bottom toolbar', async ({ page, request }) => {
    await open(page, request, [{ id: 'c1', source, inTime: 0, outTime: 4, track: 0 }])
    await expect(page.getByRole('button', { name: 'Subtitles', exact: true })).toHaveCount(1)
    await page.getByRole('button', { name: 'Subtitles', exact: true }).click()
    await expect(page.getByRole('dialog')).toContainText('Subtitles')
  })
})
