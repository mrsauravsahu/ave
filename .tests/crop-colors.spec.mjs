import { test, expect } from '@playwright/test'
import { writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { generateRedGreenVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { frameColors, grabFrame, renderEdit, uploadVideo } from './fixtures/render.mjs'

// Does a crop really crop? The source is red on its left half and green on its
// right, so which colours reach the output (the render) and the preview shows
// which part of the picture the crop kept.

test.describe.configure({ mode: 'default' })

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CACHE = path.resolve(__dirname, '.cache')

// A grid of points over the frame, in percent. Edges are left out so encoder blur
// at the red/green seam and at the frame border never decides a result.
const GRID = []
for (const x of [10, 30, 50, 70, 90]) for (const y of [10, 30, 50, 70, 90]) GRID.push([x, y])

const state = (clips) => ({ clips, textOverlays: [], shapes: [], audioClips: [], showSubtitles: false })
const crop = (extra) => ({ type: 'crop', stretch: false, ...extra })
const colorsAt = async (file, frame = 15) => {
  const per = await frameColors(file, GRID)
  return new Set(per.map((p) => p[frame]))
}

test.describe('crop keeps the part of the picture it names', () => {
  test.setTimeout(180000)
  let projectName
  let source
  const base = () => `/api/projects/${encodeURIComponent(projectName)}`

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'cropcolors')
    source = (await uploadVideo(request, projectName, await generateRedGreenVideo(4), 'red-green.mp4')).filename
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const clip = (filters) => ({ id: 'm', source, inTime: 0, outTime: 1, ...(filters ? { filters } : {}) })

  test.describe('render, 16:9 project', () => {
    test.beforeAll(async ({ request }) => {
      expect((await request.patch(`${base()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    })

    test('control: no crop shows both red and green', async ({ request }) => {
      const out = await renderEdit(request, projectName, state([clip()]))
      expect([...(await colorsAt(out))].sort()).toEqual(['green', 'red'])
    })

    test('free crop of the left half is all red', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([clip([crop({ aspectRatio: '16:9', rect: { x: 0, y: 0, width: 0.5, height: 1 } })])]),
      )
      const colors = await colorsAt(out)
      expect(colors.has('green'), 'no green from the right half').toBe(false)
      expect(colors.has('red')).toBe(true)
    })

    test('free crop of the right half is all green', async ({ request }) => {
      const out = await renderEdit(
        request,
        projectName,
        state([clip([crop({ aspectRatio: '16:9', rect: { x: 0.5, y: 0, width: 0.5, height: 1 } })])]),
      )
      const colors = await colorsAt(out)
      expect(colors.has('red'), 'no red from the left half').toBe(false)
      expect(colors.has('green')).toBe(true)
    })

    test('a 9:16 crop slid fully left is red, fully right is green', async ({ request }) => {
      for (const [offsetX, want, other] of [
        [-1, 'red', 'green'],
        [1, 'green', 'red'],
      ]) {
        const out = await renderEdit(
          request,
          projectName,
          state([clip([crop({ aspectRatio: '9:16', offsetX, offsetY: 0 })])]),
        )
        const colors = await colorsAt(out)
        expect(colors.has(other), `offsetX ${offsetX}: no ${other}`).toBe(false)
        expect(colors.has(want), `offsetX ${offsetX}: ${want}`).toBe(true)
      }
    })
  })

  test.describe('9:16 project (a reel from a 16:9 source)', () => {
    test.use({ viewport: { width: 900, height: 900 } })
    test.beforeAll(async ({ request }) => {
      expect((await request.patch(`${base()}/aspect`, { data: { aspect: '9:16' } })).ok()).toBeTruthy()
    })
    test.afterAll(async ({ request }) => {
      await request.patch(`${base()}/aspect`, { data: { aspect: '16:9' } })
    })

    test('render: a free crop of the left half is all red, of the right half all green', async ({ request }) => {
      for (const [x, want, other] of [
        [0, 'red', 'green'],
        [0.5, 'green', 'red'],
      ]) {
        const out = await renderEdit(
          request,
          projectName,
          state([clip([crop({ aspectRatio: '9:16', rect: { x, y: 0, width: 0.5, height: 1 } })])]),
        )
        const colors = await colorsAt(out)
        expect(colors.has(other), `rect.x ${x}: no ${other}`).toBe(false)
        expect(colors.has(want), `rect.x ${x}: ${want}`).toBe(true)
      }
    })

    test('render: a 9:16 crop slid fully left is red, fully right is green', async ({ request }) => {
      for (const [offsetX, want, other] of [
        [-1, 'red', 'green'],
        [1, 'green', 'red'],
      ]) {
        const out = await renderEdit(
          request,
          projectName,
          state([clip([crop({ aspectRatio: '9:16', offsetX, offsetY: 0 })])]),
        )
        const colors = await colorsAt(out)
        expect(colors.has(other), `offsetX ${offsetX}: no ${other}`).toBe(false)
        expect(colors.has(want), `offsetX ${offsetX}: ${want}`).toBe(true)
      }
    })
  })

  test.describe('Crop tab, driven by hand', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

    test('Free: drag the right edge to the middle, apply: saved, previewed and rendered as the left half', async ({
      page,
      request,
    }) => {
      expect((await request.patch(`${base()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
      expect((await request.put(`${base()}/editor`, { data: state([clip()]) })).ok()).toBeTruthy()
      await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
      await page.locator('[data-sel-key="clip:m"]').first().click()
      await page.getByTitle('Place, scale and rotate this clip').click()
      const dlg = page.getByRole('dialog', { name: 'Clip settings' })
      await dlg.getByRole('button', { name: 'Crop', exact: true }).click()
      await dlg.getByRole('button', { name: 'Free', exact: true }).click()
      const box = page.getByTestId('crop-box')
      await expect(box).toBeVisible()
      const b = await box.boundingBox()
      const h = await page.locator('[data-testid="crop-box"] [data-handle="e"]').boundingBox()
      const x = h.x + h.width / 2,
        y = h.y + h.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - b.width / 4, y, { steps: 6 })
      await page.mouse.move(x - b.width / 2 + 6, y, { steps: 6 })
      await page.mouse.up()
      await dlg.getByRole('button', { name: 'Apply crop' }).click()

      let saved
      await expect
        .poll(
          async () => {
            const st = await (await request.get(`${base()}/editor`)).json()
            saved = st.clips?.find((c) => c.id === 'm')?.filters?.find((f) => f.type === 'crop')
            return saved?.rect ?? null
          },
          { timeout: 15000 },
        )
        .not.toBeNull()
      expect(saved.rect.x).toBeCloseTo(0, 1)
      expect(saved.rect.width).toBeLessThan(0.55)

      // The render of what was saved is the left half only.
      const st = await (await request.get(`${base()}/editor`)).json()
      const out = await renderEdit(request, projectName, st)
      const colors = await colorsAt(out)
      expect(colors.has('green'), 'render: no green').toBe(false)
      expect(colors.has('red'), 'render: red').toBe(true)

      // And the preview, with the dialog closed, shows the same.
      await page.keyboard.press('Escape')
      await page.waitForTimeout(1000)
      const main = page.locator('[aria-label="Main video layer"]')
      const shot = await main.locator('xpath=ancestor::*[2]').screenshot()
      const file = path.join(CACHE, `crop-ui-${Date.now()}.png`)
      writeFileSync(file, shot)
      const f = await grabFrame(file, 0, { width: 120 })
      let green = 0,
        red = 0
      for (let i = 0; i < f.data.length; i += 3) {
        const [r, g, bl] = [f.data[i], f.data[i + 1], f.data[i + 2]]
        if (g > 80 && r < 80 && bl < 80) green++
        else if (r > 150 && g < 80 && bl < 80) red++
      }
      expect(green, 'preview: green pixels').toBeLessThan(f.width)
      expect(red, 'preview: red pixels').toBeGreaterThan(f.width * 4)
    })
  })

  test.describe('preview', () => {
    test.use({ viewport: { width: 900, height: 900 } })

    // What the editor draws for the main layer, as the colours it holds.
    async function previewColors(page, request, filters) {
      expect((await request.put(`${base()}/editor`, { data: state([clip(filters)]) })).ok()).toBeTruthy()
      await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
      const main = page.locator('[aria-label="Main video layer"]')
      await expect(main).toBeAttached()
      // Let the first frame paint (the layer is a video or a graded canvas).
      await page.waitForTimeout(1500)
      const frame = main.locator('xpath=ancestor::*[2]')
      const shot = await frame.screenshot()
      const file = path.join(CACHE, `crop-preview-${Date.now()}.png`)
      writeFileSync(file, shot)
      const f = await grabFrame(file, 0, { width: 200 })
      const seen = new Set()
      for (let gy = 0.1; gy < 1; gy += 0.2)
        for (let gx = 0.1; gx < 1; gx += 0.2) {
          const o = (Math.floor(gy * f.height) * f.width + Math.floor(gx * f.width)) * 3
          const [r, g, b] = [f.data[o], f.data[o + 1], f.data[o + 2]]
          if (r > 150 && g < 80 && b < 80) seen.add('red')
          else if (g > 80 && r < 80 && b < 80) seen.add('green')
        }
      return seen
    }

    test.beforeAll(async ({ request }) => {
      expect((await request.patch(`${base()}/aspect`, { data: { aspect: '16:9' } })).ok()).toBeTruthy()
    })

    test('control: no crop previews both red and green', async ({ page, request }) => {
      expect([...(await previewColors(page, request, null))].sort()).toEqual(['green', 'red'])
    })

    test('free crop of the left half previews only red', async ({ page, request }) => {
      const seen = await previewColors(page, request, [
        crop({ aspectRatio: '16:9', rect: { x: 0, y: 0, width: 0.5, height: 1 } }),
      ])
      expect(seen.has('green'), 'green from the cropped-away half').toBe(false)
      expect(seen.has('red')).toBe(true)
    })

    test('a 9:16 crop slid fully right previews only green', async ({ page, request }) => {
      const seen = await previewColors(page, request, [crop({ aspectRatio: '9:16', offsetX: 1, offsetY: 0 })])
      expect(seen.has('red'), 'red from the cropped-away half').toBe(false)
      expect(seen.has('green')).toBe(true)
    })
  })
})
