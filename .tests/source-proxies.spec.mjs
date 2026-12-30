import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// Proxies: small copies of a project's sources, made on request, that the editor
// preview plays in place of the originals.

test.describe.configure({ mode: 'serial' })

test.describe('source proxies', () => {
  test.setTimeout(60000)
  let projectName
  const files = []
  const api = (p) => `/api/projects/${encodeURIComponent(projectName)}${p}`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'proxies')
    for (const color of ['green', 'red']) {
      const up = await request.post(api('/inputs'), {
        multipart: {
          video: {
            name: `${color}.mp4`,
            mimeType: 'video/mp4',
            buffer: await readFile(await generateSolidColorVideo(color, 8)),
          },
        },
      })
      files.push((await up.json()).filename)
    }
    await request.put(api('/editor'), {
      data: {
        clips: files.map((source, i) => ({ id: `c${i}`, source, inTime: 0, outTime: 8 })),
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const video = (page) => page.getByLabel('Main video layer').locator('video')
  async function open(page) {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c0"]')).toBeVisible({ timeout: 20000 })
    await expect.poll(() => video(page).evaluate((v) => v.readyState), { timeout: 15000 }).toBeGreaterThan(1)
  }

  test('made from the tool rail, and the preview moves to them where it was', async ({ page, request }) => {
    await open(page)
    await expect(video(page)).toHaveAttribute('src', /\/public\//)
    await page.getByTitle(/Go to a time or frame/).click()
    await page.getByLabel('Go to time or frame').fill('00:03:00')
    await page.keyboard.press('Enter')
    await expect.poll(() => video(page).evaluate((v) => v.currentTime)).toBeCloseTo(3, 1)

    await page.getByRole('button', { name: /^Proxies/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Proxies' })
    await sheet.getByRole('button', { name: 'Make 2 proxies' }).click()
    await expect(sheet.getByText(/^Ready/)).toHaveCount(2, { timeout: 40000 })
    await expect(video(page)).toHaveAttribute('src', /\/proxies\//)
    await expect.poll(() => video(page).evaluate((v) => v.readyState)).toBeGreaterThan(1)
    expect(await video(page).evaluate((v) => v.currentTime)).toBeCloseTo(3, 1)

    const { proxies } = await (await request.get(api('/proxies'))).json()
    expect(proxies.map((p) => p.state)).toEqual(['ready', 'ready'])
    expect(Math.min(...(await video(page).evaluate((v) => [v.videoWidth, v.videoHeight])))).toBeLessThanOrEqual(540)
  })

  test('a switch while playing carries on, and the choice is remembered', async ({ page }) => {
    await open(page)
    await expect(video(page)).toHaveAttribute('src', /\/proxies\//)
    await page.getByRole('button', { name: /^Proxies/ }).click()
    const toggle = page.getByRole('dialog', { name: 'Proxies' }).getByRole('switch')
    await page.evaluate(() => document.activeElement?.blur())
    await page.getByRole('button', { name: 'Play', exact: true }).first().dispatchEvent('click')
    await expect.poll(() => video(page).evaluate((v) => v.currentTime)).toBeGreaterThan(0.6)
    await toggle.click()
    await expect(video(page)).toHaveAttribute('src', /\/public\//)
    await expect.poll(() => video(page).evaluate((v) => !v.paused && v.currentTime > 1)).toBe(true)
    await page.reload()
    await expect(video(page)).toHaveAttribute('src', /\/public\//, { timeout: 15000 })
  })

  test('a renamed source keeps its proxy; an unknown file has none', async ({ request }) => {
    const res = await request.post(api('/rename-input'), { data: { file: files[1], newName: 'renamed' } })
    if (res.ok()) {
      const { proxies } = await (await request.get(api('/proxies'))).json()
      expect(proxies.every((p) => p.state === 'ready')).toBe(true)
      expect(proxies.some((p) => p.file.startsWith('renamed'))).toBe(true)
    } else throw new Error(await res.text())
    expect((await request.get(api('/proxies/nope.mp4'))).status()).toBe(404)
    expect((await request.get(api('/proxies/..%2F..%2Fave.json'))).status()).toBe(404)
  })
})

test.describe('proxies on this device', () => {
  test.setTimeout(90000)
  let projectName
  const api = (p) => `/api/projects/${encodeURIComponent(projectName)}${p}`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'device-proxies')
    const up = await request.post(api('/inputs'), {
      multipart: {
        video: {
          name: 'blue.mp4',
          mimeType: 'video/mp4',
          buffer: await readFile(await generateSolidColorVideo('blue', 8)),
        },
      },
    })
    const source = (await up.json()).filename
    await request.put(api('/editor'), {
      data: {
        clips: [{ id: 'c0', source, inTime: 0, outTime: 8 }],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await request.post(api('/proxies'))
    await expect
      .poll(async () => (await (await request.get(api('/proxies'))).json()).proxies[0].state, { timeout: 40000 })
      .toBe('ready')
  })
  test.afterAll(() => cleanupTestProject(projectName))

  test('downloaded, played without the server, kept over a reload, and removed', async ({ page }) => {
    const video = page.getByLabel('Main video layer').locator('video')
    const sheet = page.getByRole('dialog', { name: 'Proxies' })
    const editor = `/project/${encodeURIComponent(projectName)}/editor`
    await page.goto(editor)
    await expect(video).toHaveAttribute('src', /\/proxies\//, { timeout: 20000 })

    // A download that fails says so and leaves nothing behind.
    await page.getByRole('button', { name: /^Proxies/ }).click()
    await page.route('**/proxies/*.mp4', (r) => r.fulfill({ status: 200, body: 'short' }))
    await sheet.getByRole('button', { name: /^Download to this device/ }).click()
    await expect(sheet.getByText(/changed while it was downloading/)).toBeVisible()
    await expect(video).toHaveAttribute('src', /\/proxies\//)
    await page.unroute('**/proxies/*.mp4')

    await sheet.getByRole('button', { name: /^Download to this device/ }).click()
    await expect(sheet.getByText(/^On device/)).toBeVisible({ timeout: 15000 })
    await expect(video).toHaveAttribute('src', /^blob:/)

    // From here the server's copies are out of reach: only the device's can play.
    await page.route(/\/(proxies|public)\/[^/]+\.mp4$/, (r) => r.abort())
    await page.reload()
    await expect(video).toHaveAttribute('src', /^blob:/, { timeout: 20000 })
    await expect.poll(() => video.evaluate((v) => v.readyState), { timeout: 15000 }).toBeGreaterThan(1)
    await video.evaluate((v) => {
      v.currentTime = 6
    })
    await expect.poll(() => video.evaluate((v) => !v.seeking && v.currentTime)).toBeCloseTo(6, 1)
    await page.unroute(/\/(proxies|public)\/[^/]+\.mp4$/)

    await page.goto('/settings')
    await expect(page.getByText(/MB, from every project and server/)).toBeVisible()
    await page.goto(editor)
    await page.getByRole('button', { name: /^Proxies/ }).click()
    await sheet.getByRole('button', { name: /^Remove from this device/ }).click()
    await expect(video).toHaveAttribute('src', /\/proxies\//)
    await page.reload()
    await expect(video).toHaveAttribute('src', /\/proxies\//, { timeout: 20000 })
    await page.goto('/settings')
    await expect(page.getByText('None. Download them from Proxies in the editor.')).toBeVisible()
  })
})
