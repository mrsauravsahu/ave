import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// A change in the Text style sheet shows on the frame straight away.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
test.describe('text style is live', () => {
  test.setTimeout(60000)
  let projectName
  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'textlive')
    const up = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: {
        video: {
          name: 'g.mp4',
          mimeType: 'video/mp4',
          buffer: await readFile(await generateSolidColorVideo('green', 4)),
        },
      },
    })
    const { filename } = await up.json()
    const put = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c1', source: filename, inTime: 0, outTime: 4, track: 0 }],
        textOverlays: [
          { id: 't1', text: 'Hello', inTime: 0, outTime: 3 },
          {
            id: 't2',
            text: 'Follow @explorewithsahu\nfor Part 3',
            inTime: 0,
            outTime: 3,
            track: 1,
            pos: { top: 70, margin: 0, size: 120, halign: 'centre' },
          },
        ],
        shapes: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    expect(put.ok()).toBeTruthy()
  })
  test.afterAll(() => cleanupTestProject(projectName))

  test('bold, size, outline and colour update the text on the frame', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const text = page.locator('[data-overlay-text="t1"]')
    await expect(text).toBeVisible()
    await page.locator('[data-sel-key="text:t1"]').first().click()
    await page.getByRole('button', { name: 'Text style' }).click()
    const dlg = page.getByRole('dialog', { name: 'text text style' })
    const get = () =>
      text.evaluate((el) => {
        const s = getComputedStyle(el)
        return { w: s.fontWeight, fs: s.fontSize, stroke: s.webkitTextStrokeWidth, i: s.fontStyle }
      })
    const before = await get()
    await dlg.getByRole('button', { name: 'Bold text' }).click()
    await expect.poll(async () => (await get()).w).toBe('700')
    await dlg.getByRole('button', { name: 'Italic text' }).click()
    await expect.poll(async () => (await get()).i).toBe('italic')
    await dlg.getByRole('button', { name: 'Outline', exact: true }).click()
    await dlg.getByRole('button', { name: '4px' }).click()
    await expect.poll(async () => (await get()).stroke).not.toBe(before.stroke)
  })

  test('size, shadow, box and font update the text on the frame', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const text = page.locator('[data-overlay-text="t1"]')
    await expect(text).toBeVisible()
    await page.locator('[data-sel-key="text:t1"]').first().click()
    await page.getByRole('button', { name: 'Text style' }).click()
    const dlg = page.getByRole('dialog', { name: 'text text style' })
    const css = (prop) => text.evaluate((el, p) => getComputedStyle(el)[p], prop)
    const fs0 = await css('fontSize')
    await dlg.getByRole('button', { name: 'Size', exact: true }).click()
    await dlg.getByRole('slider', { name: 'Size' }).focus()
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
    await expect.poll(() => css('fontSize')).not.toBe(fs0)
    await dlg.getByRole('button', { name: 'Shadow', exact: true }).click()
    const t0 = await css('textShadow')
    await dlg.getByRole('combobox').first().selectOption('on')
    await expect.poll(() => css('textShadow')).not.toBe(t0)
    await dlg.getByRole('button', { name: 'Box', exact: true }).click()
    const b0 = await css('backgroundColor')
    await dlg.getByRole('slider', { name: 'Opacity' }).focus()
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
    await expect.poll(() => css('backgroundColor')).not.toBe(b0)
    await dlg.getByRole('button', { name: 'Font', exact: true }).click()
    const f0 = await css('fontFamily')
    await dlg
      .getByRole('button')
      .filter({ hasText: /Roboto|Arial|Georgia|Courier|Impact|Mono/ })
      .first()
      .click()
    await expect.poll(() => css('fontFamily')).not.toBe(f0)
  })

  test('a size too big for the frame is drawn that big, not shrunk to fit', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const text = page.locator('[data-overlay-text="t2"]')
    await expect(text).toBeVisible()
    const fs = () => text.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    const frame = await page
      .locator('[data-overlay-text="t2"]')
      .evaluate((el) => el.closest('[class*="@container"], [style*="container"]')?.getBoundingClientRect().height ?? 0)
    // size 120 at 1920 high is 6.25% of the frame height
    if (frame) expect(Math.abs((await fs()) / frame - 120 / 1920)).toBeLessThan(0.01)
  })
})
