import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

test.describe('needle lands on the clicked item edge', () => {
  test.setTimeout(90000)
  let projectName
  const src = {}

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'needle')
    for (const color of ['red', 'blue']) {
      const file = await generateSolidColorVideo(color, 4)
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename
    }
  })
  test.afterAll(() => cleanupTestProject(projectName))

  // Near a clip's start: that is what takes the needle there on the first click.
  // Past the trim handle of a selected clip before it, which lies over the first 15px.
  const START = { position: { x: 18, y: 12 } }
  const clock = (page) => page.getByRole('button', { name: /^\d\d:\d\d:\d\d$/ })

  test('clicking the second clip near its start parks the needle on its start', async ({ page, request }) => {
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible()
    await page.waitForLoadState('networkidle')

    await page.locator('[data-clip-id="c-blue"]').click(START)
    await expect(clock(page)).toHaveText('00:02:00')
    // The needle is a fixed centre line; the strip scrolls under it. Landing on
    // the clip's start time only reads as "at the edge" if the two line up.
    const needle = await page.getByTestId('needle-head').boundingBox()
    const blue = await page.locator('[data-clip-id="c-blue"]').boundingBox()
    expect(Math.abs(needle.x + needle.width / 2 - blue.x)).toBeLessThan(2)
    await page.locator('[data-clip-id="c-red"]').click(START)
    await expect(clock(page)).toHaveText('00:00:00')
    // Clicking the one already selected still returns the needle to its edge.
    await page.locator('[data-clip-id="c-blue"]').click(START)
    await page.locator('[data-clip-id="c-blue"]').click(START)
    await expect(clock(page)).toHaveText('00:02:00')
  })

  test('a click inside a clip only focuses it; the next goes to the end of the clicked half', async ({
    page,
    request,
  }) => {
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c-red', source: src.red, inTime: 0, outTime: 4 }],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const red = page.locator('[data-clip-id="c-red"]')
    await expect(red).toBeVisible()
    await page.waitForLoadState('networkidle')
    // Bring the point under the pointer first: scrolling the strip moves the needle.
    const at = async (part) => ({ position: { x: (await red.boundingBox()).width * part, y: 12 } })
    await red.hover(await at(0.4))
    const before = await clock(page).textContent()
    await red.click(await at(0.4))
    await expect(red).toHaveCSS('outline-style', 'solid')
    await expect(clock(page)).toHaveText(before)
    await red.click(await at(0.4))
    await expect(clock(page)).toHaveText('00:00:00')
    await red.click(await at(0.6))
    await expect(clock(page)).toHaveText(/^00:0(4:00|3:29)$/)
  })

  test('a gap before the clip, and a clip on an upper layer', async ({ page, request }) => {
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2, gapBefore: 1 },
          { id: 'c-up', source: src.red, inTime: 0, outTime: 1, track: 1, assembledInTime: 3.5, assembledOutTime: 4.5 },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible()
    await page.waitForLoadState('networkidle')

    await page.locator('[data-clip-id="c-blue"]').click(START)
    await expect(clock(page)).toHaveText('00:03:00')
    await page.locator('[data-clip-id="c-up"]').click(START)
    await expect(clock(page)).toHaveText('00:03:15')
  })

  test('on a phone-width viewport too', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await page.locator('[data-clip-id="c-blue"]').click(START)
    await expect(clock(page)).toHaveText('00:02:00')
  })

  test('a touch tap with a little finger jitter still counts as a tap', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible()
    await page.waitForLoadState('networkidle')

    // A finger never lands and lifts on the same pixel: a few px of drift must
    // still read as a tap, not as a drag that swallows the click.
    await page.locator('[data-clip-id="c-blue"]').scrollIntoViewIfNeeded()
    const box = await page.locator('[data-clip-id="c-blue"]').boundingBox()
    const vp = page.viewportSize()
    const cx = Math.min(box.x + 10, vp.width - 20),
      cy = Math.min(box.y + box.height / 2, vp.height - 20)
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 5, cy + 1)
    await page.mouse.up()
    await expect(clock(page)).toHaveText('00:02:00')
  })

  test('a text overlay parks the needle on its in point', async ({ page, request }) => {
    await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          { id: 'c-red', source: src.red, inTime: 0, outTime: 2 },
          { id: 'c-blue', source: src.blue, inTime: 0, outTime: 2 },
        ],
        textOverlays: [{ id: 't1', text: 'hello', inTime: 2.5, outTime: 3.5 }],
        audioClips: [],
        showSubtitles: false,
      },
    })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-clip-id="c-red"]')).toBeVisible()
    await page.waitForLoadState('networkidle')

    await page.locator('[data-sel-key="text:t1"]').click()
    await expect(clock(page)).toHaveText('00:02:15')
  })
})
