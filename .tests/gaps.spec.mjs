import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// Remove all gaps on a video layer, and deselecting on empty timeline.
test.describe.configure({ mode: 'default' })
test.describe('gaps and empty timeline', () => {
  test.setTimeout(60000)
  let projectName
  const src = {}
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`
  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'gaps')
    for (const color of ['red', 'blue'])
      src[color] = (
        await uploadVideo(request, projectName, await generateSolidColorVideo(color, 8), `${color}.mp4`)
      ).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const main = (id, a, b, gapBefore) => ({
    id,
    source: src.red,
    inTime: a,
    outTime: b,
    ...(gapBefore ? { gapBefore } : {}),
  })
  const layer = (id, color, track, a, b) => ({
    id,
    source: src[color],
    inTime: a,
    outTime: b,
    track,
    assembledInTime: a,
    assembledOutTime: b,
    layout: { x: 0, y: 0, width: 100, height: 100 },
  })
  const V1 = () => [main('a', 1, 2, 1), main('b', 4, 5, 2)]
  const clipsNow = async (request) => (await (await request.get(`${api()}/editor`)).json()).clips
  const tile = (page, id) => page.locator(`[data-clip-id="${id}"]`)
  async function open(page, request, clips) {
    expect(
      (
        await request.put(`${api()}/editor`, {
          data: { clips, textOverlays: [], audioClips: [], showSubtitles: false },
        })
      ).ok(),
    ).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(tile(page, clips[0].id)).toBeVisible()
    await page.waitForLoadState('networkidle')
  }

  test('V1 closes up alone; undo brings the gaps back', async ({ page, request }) => {
    await open(page, request, [...V1(), layer('q', 'red', 1, 2, 4)])
    await page.getByRole('button', { name: 'Video layer 1 options' }).click()
    await page.getByRole('button', { name: 'Remove all gaps' }).click()
    await expect
      .poll(async () => (await clipsNow(request)).map((c) => [c.id, c.gapBefore ?? 0, c.assembledInTime ?? null]))
      .toEqual([
        ['a', 0, null],
        ['b', 0, null],
        ['q', 0, 2],
      ])
    await tile(page, 'a').click()
    await expect(page.getByRole('button', { name: 'Remove all gaps' })).toBeDisabled()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator('[title^="Gap "]')).toHaveCount(2)
  })

  test('deleting a layer brings the one above down; V1 is only emptied', async ({ page, request }) => {
    await open(page, request, [...V1(), layer('x', 'blue', 1, 0, 1), layer('y', 'red', 2, 0, 1)])
    await page.getByRole('button', { name: 'Video layer 2 options' }).click()
    await page.getByRole('button', { name: 'Delete layer' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(tile(page, 'x')).toHaveCount(0)
    await expect(page.locator('[data-track="1"] [data-clip-id="y"]')).toHaveCount(1)
    await expect(page.locator('[data-track="2"]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Video layer 1 options' }).click()
    await page.getByRole('button', { name: 'Delete all clips' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.locator('[data-track="0"] [data-clip-id]')).toHaveCount(0)
    await expect(tile(page, 'y')).toHaveCount(1)
  })

  test('a hidden layer is thin until it is shown again', async ({ page, request }) => {
    await open(page, request, [...V1(), layer('x', 'blue', 1, 0, 1)])
    const height = async () => (await page.locator('[data-track="1"]').boundingBox()).height
    const full = await height()
    await page.getByRole('button', { name: 'Hide video layer 2' }).click()
    expect(await height()).toBeLessThan(full / 2)
    await page.getByRole('button', { name: 'Show video layer 2' }).click()
    expect(await height()).toBe(full)
  })

  test('a layer closes up at once and V1 stays', async ({ page, request }) => {
    await open(page, request, [...V1(), layer('x', 'blue', 1, 0, 1), layer('y', 'blue', 1, 3, 4)])
    await tile(page, 'x').click()
    await page.getByRole('button', { name: 'Remove all gaps' }).click()
    await expect.poll(async () => (await clipsNow(request)).find((c) => c.id === 'y').assembledInTime).toBe(1)
    expect((await clipsNow(request)).find((c) => c.id === 'b').gapBefore).toBe(2)
  })

  test('a click on any empty timeline deselects; the ruler and a trim do not', async ({ page, request }) => {
    await open(page, request, V1())
    const back = page.getByRole('button', { name: 'Back to all tools' })
    const pick = async () => {
      await tile(page, 'a').click()
      await expect(back).toBeVisible()
    }
    const at = async (x, y) => {
      await page.mouse.click(x, y)
    }
    const row = await page.locator('[data-track="0"]').boundingBox()
    const strip = await page.getByTestId('timeline-scroll').boundingBox()
    const gap = page.locator('[title^="Gap 2.0s"]')

    await pick()
    await gap.click({ position: { x: 30, y: 20 } })
    await expect(back).toHaveCount(0)
    await pick()
    await at(strip.x + 20, row.y + 20)
    await expect(back).toHaveCount(0) // before 0:00
    await pick()
    await at(strip.x + 20, row.y - 3)
    await expect(back).toHaveCount(0) // between rows
    await pick()
    await at(strip.x - 4, row.y + 20)
    await expect(back).toHaveCount(0) // the left margin

    await pick()
    await page.getByTestId('ruler').click({ position: { x: 60, y: 8 } })
    await expect(back).toBeVisible()
    const grip = await tile(page, 'a').locator('[data-trim="out"]').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 20)
    await page.mouse.down()
    await page.mouse.move(grip.x + 40, grip.y - 45, { steps: 5 })
    await page.mouse.up()
    await expect(back).toBeVisible()
  })
})
