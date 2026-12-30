import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// The Crop tab: a box over the whole picture with a handle on every edge and
// corner. A preset ratio keeps its shape while it is resized; Free keeps none.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test.describe('free crop', () => {
  test.setTimeout(90000)
  let projectName
  const url = () => `/api/projects/${encodeURIComponent(projectName)}/editor`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'freecrop')
    const file = await generateSolidColorVideo('green', 4)
    const up = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: { video: { name: 'g.mp4', mimeType: 'video/mp4', buffer: await readFile(file) } },
    })
    const { filename } = await up.json()
    const put = await request.put(url(), {
      data: {
        clips: [{ id: 'c1', source: filename, inTime: 0, outTime: 4, track: 0 }],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    expect(put.ok()).toBeTruthy()
  })
  test.afterAll(() => cleanupTestProject(projectName))

  async function openCrop(page) {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await page.locator('[data-sel-key="clip:c1"]').first().click()
    await page.getByTitle('Place, scale and rotate this clip').click()
    const dlg = page.getByRole('dialog', { name: 'Clip settings' })
    await dlg.getByRole('button', { name: 'Crop', exact: true }).click()
    return dlg
  }

  async function drag(page, handle, dx, dy) {
    const b = await page.locator(`[data-testid="crop-box"] [data-handle="${handle}"]`).boundingBox()
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 })
    await page.mouse.move(x + dx, y + dy, { steps: 4 })
    await page.mouse.up()
  }

  const savedCrop = async (request) => {
    const st = await (await request.get(url())).json()
    return st.clips?.find((c) => c.id === 'c1')?.filters?.find((f) => f.type === 'crop') ?? null
  }

  test('Free: drag two corners to any shape, apply, and the clip keeps that rectangle', async ({ page, request }) => {
    const dlg = await openCrop(page)
    await dlg.getByRole('button', { name: 'Free', exact: true }).click()
    await expect(page.getByTestId('crop-box')).toBeVisible()
    await drag(page, 'se', -60, -40)
    await drag(page, 'nw', 30, 10)
    await dlg.getByRole('button', { name: 'Apply crop' }).click()
    await expect.poll(async () => (await savedCrop(request))?.rect ?? null, { timeout: 15000 }).not.toBeNull()
    const { rect, stretch } = await savedCrop(request)
    expect(stretch).toBe(false)
    expect(rect.width).toBeGreaterThan(0.05)
    expect(rect.width).toBeLessThan(0.95)
    expect(rect.height).toBeLessThan(0.95)
    expect(rect.x).toBeGreaterThan(0)
    expect(rect.x + rect.width).toBeLessThanOrEqual(1.0001)
  })

  test('a preset ratio keeps its shape when a handle is dragged', async ({ page, request }) => {
    await request.put(url(), {
      data: {
        clips: [
          {
            id: 'c1',
            source: (await (await request.get(url())).json()).clips[0].source,
            inTime: 0,
            outTime: 4,
            track: 0,
          },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    const dlg = await openCrop(page)
    await dlg.getByRole('button', { name: '1:1', exact: true }).click()
    await expect(page.getByTestId('crop-box')).toBeVisible()
    await drag(page, 'se', -40, -40)
    await dlg.getByRole('button', { name: 'Apply crop' }).click()
    await expect.poll(async () => (await savedCrop(request))?.rect ?? null, { timeout: 15000 }).not.toBeNull()
    const { rect, aspectRatio } = await savedCrop(request)
    const dims = await page.evaluate(() => {
      const v = document.querySelector('video')
      return { w: v.videoWidth, h: v.videoHeight }
    })
    expect(aspectRatio).toBe('1:1')
    expect((rect.width * dims.w) / (rect.height * dims.h)).toBeCloseTo(1, 1)
  })
})
