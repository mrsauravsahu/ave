import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// Every layer kind has one dialog: a Sheet with tabs, a drawer along the
// bottom (30% of the screen) on a phone.

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test.describe('layer sheets', () => {
  test.setTimeout(90000)
  let projectName

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'layersheet')
    const file = await generateSolidColorVideo('green', 4)
    const up = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
      multipart: { video: { name: 'g.mp4', mimeType: 'video/mp4', buffer: await readFile(file) } },
    })
    const { filename } = await up.json()
    const put = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c1', source: filename, inTime: 0, outTime: 4, track: 0 }],
        textOverlays: [{ id: 't1', text: 'Hello', inTime: 0, outTime: 3 }],
        shapes: [
          {
            id: 's1',
            inTime: 0,
            outTime: 3,
            shape: 'rect',
            layout: { x: 10, y: 10, width: 30, height: 20 },
            blur: 0,
            color: '#000000',
            opacity: 0.5,
          },
        ],
        audioClips: [],
        showSubtitles: false,
      },
    })
    expect(put.ok()).toBeTruthy()
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const open = (page) => page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
  const drawerRatio = async (page, label) => {
    const box = await page.getByRole('dialog', { name: label }).boundingBox()
    const vh = page.viewportSize().height
    expect(box.height / vh).toBeGreaterThan(0.27)
    expect(box.height / vh).toBeLessThan(0.33)
    expect(box.y + box.height).toBeGreaterThan(vh - 2) // sits on the bottom edge
  }

  test('a text layer: font, size, outline, shadow, box and layout in one drawer', async ({ page }) => {
    await open(page)
    await page.locator('[data-sel-key="text:t1"]').first().click()
    await page.getByRole('button', { name: 'Text style' }).click()
    const dlg = page.getByRole('dialog', { name: 'text text style' })
    await expect(dlg).toBeVisible()
    for (const tab of ['Font', 'Size', 'Outline', 'Shadow', 'Box', 'Layout'])
      await expect(dlg.getByRole('button', { name: tab, exact: true })).toBeVisible()
    await drawerRatio(page, 'text text style')

    await dlg.getByRole('button', { name: 'Shadow', exact: true }).click()
    await dlg.getByRole('combobox').first().selectOption('on')
    await expect(page.locator('[data-sel-key="text:t1"]')).toBeVisible()
    await page.screenshot({ path: '.tests/results/layer-sheet-text-shadow.png' })
    await dlg.getByRole('button', { name: 'Layout', exact: true }).click()
    await page.screenshot({ path: '.tests/results/layer-sheet-text-layout.png' })
  })

  test('a shape: form, blur and fill in one drawer', async ({ page }) => {
    await open(page)
    await page.locator('[data-sel-key="shape:s1"]').first().click()
    await page.getByRole('button', { name: 'Shape style' }).click()
    const dlg = page.getByRole('dialog', { name: 'Shape settings' })
    await expect(dlg).toBeVisible()
    for (const tab of ['Form', 'Blur', 'Fill'])
      await expect(dlg.getByRole('button', { name: tab, exact: true })).toBeVisible()
    await drawerRatio(page, 'Shape settings')
  })

  test('a clip: scale, rotation, position, crop, filter and adjust in one drawer', async ({ page }) => {
    await open(page)
    await page.locator('[data-sel-key="clip:c1"]').first().click()
    await page.getByTitle('Place, scale and rotate this clip').click()
    const dlg = page.getByRole('dialog', { name: 'Clip settings' })
    await expect(dlg).toBeVisible()
    for (const tab of ['Scale', 'Rotation', 'Position', 'Crop', 'Filter', 'Adjust'])
      await expect(dlg.getByRole('button', { name: tab, exact: true })).toBeVisible()
    await drawerRatio(page, 'Clip settings')
    await dlg.getByRole('button', { name: 'Filter', exact: true }).click()
    await expect(dlg.getByRole('button', { name: 'None' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Adjust', exact: true }).click()
    await expect(dlg.getByRole('button', { name: 'Exposure' })).toBeVisible()
    await dlg.getByRole('button', { name: 'Crop', exact: true }).click()
    await expect(dlg.getByRole('button', { name: 'Apply crop' })).toBeVisible()
  })

  test('split, remove and the rest of the item tools share the bottom rail', async ({ page }) => {
    await open(page)
    await page.locator('[data-sel-key="clip:c1"]').first().click()
    const vh = page.viewportSize().height
    for (const title of ['Place, scale and rotate this clip', 'Duplicate this clip']) {
      const box = await page.getByTitle(title).boundingBox()
      expect(box.y).toBeGreaterThan(vh * 0.8) // in the bottom rail, not the timeline header
    }
    const rail = page.getByTitle('Add a text overlay at the needle')
    const del = page.getByRole('button', { name: 'Delete', exact: true }).first()
    expect((await rail.boundingBox()).y).toBeCloseTo((await del.boundingBox()).y, -1) // same row
    await page.screenshot({ path: '.tests/results/layer-sheet-rail.png' })
  })

  test('the edit settings (aspect ratio, quality) open from the rail on a phone', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Edit settings' }).filter({ hasText: 'Settings' }).click()
    const dlg = page.getByRole('dialog', { name: 'Edit settings' })
    await expect(dlg).toBeVisible()
    await expect(dlg.getByText(/quality/i).first()).toBeVisible()
  })
})
