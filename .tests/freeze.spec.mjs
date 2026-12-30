import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// Freeze: cut the clip at the needle and hold that frame for 3 s between the halves.
test.describe.configure({ mode: 'default' })
test.describe('freeze frame', () => {
  test.setTimeout(90000)
  let projectName, video
  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'freeze')
    video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 4), 'red.mp4')).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))
  const api = (p) => `/api/projects/${encodeURIComponent(projectName)}/${p}`

  test('the server makes a 3 s still clip of a frame', async ({ request }) => {
    const res = await request.post(api('freezes'), { data: { source: video, time: 1.5 } })
    expect(res.status()).toBe(201)
    const f = await res.json()
    expect(f.filename).toMatch(/^freeze-red-\d+\.mp4$/)
    expect(f.duration).toBeGreaterThan(2.8)
    expect(f.duration).toBeLessThan(3.3)
    expect((await request.post(api('freezes'), { data: { source: 'nope.mp4', time: 1 } })).status()).toBe(404)
    expect((await request.post(api('freezes'), { data: { source: '../x', time: 1 } })).status()).toBe(404)
    expect((await request.post(api('freezes'), { data: { source: video, time: -1 } })).status()).toBe(400)
  })

  test('Freeze splits the clip at the needle and adds 3 s between the halves', async ({ page, request }) => {
    await request.put(api('editor'), {
      data: {
        clips: [{ id: 'c', source: video, inTime: 0, outTime: 4 }],
        textOverlays: [],
        shapes: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const freeze = page.getByRole('button', { name: 'Freeze frame' })
    await page.waitForLoadState('networkidle')
    await page.locator('[data-sel-key="clip:c"]').first().click()
    await expect(page.getByTestId('needle-head')).toHaveAttribute('aria-valuenow', '2')
    await expect(freeze).toBeEnabled()
    await freeze.click()
    await expect(page.locator('[data-sel-key^="clip:clip-"]')).toHaveCount(3)
    // 4 s of footage plus the 3 s still.
    await expect(page.getByTestId('needle-head')).toHaveAttribute('aria-valuemax', /^7(\.\d+)?$/)
  })
})
