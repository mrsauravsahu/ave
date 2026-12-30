import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// A 4:3 picture in a 9:16 frame: the preview shows the same frame and picture as
// the render, with layers placed in the picture, not in the frame.

test.describe('preview of a 4:3 picture in a 9:16 frame', () => {
  test.setTimeout(90000)
  let projectName

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'frame')
    const base = `/api/projects/${encodeURIComponent(projectName)}`
    const video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 3), 'red.mp4')).filename
    const blue = (await uploadVideo(request, projectName, await generateSolidColorVideo('blue', 3), 'blue.mp4'))
      .filename
    expect((await request.patch(`${base}/aspect`, { data: { aspect: '4:3-in-9:16' } })).ok()).toBeTruthy()
    const res = await request.put(`${base}/editor`, {
      data: {
        clips: [
          { id: 'm', source: video, inTime: 0, outTime: 3 },
          {
            id: 'l',
            source: blue,
            track: 1,
            inTime: 0,
            outTime: 3,
            assembledInTime: 0,
            assembledOutTime: 3,
            layout: { x: 50, y: 50, width: 50, height: 50 },
          },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: false,
        shapes: [
          { id: 's', shape: 'rect', inTime: 0, outTime: 3, layout: { x: 0, y: 0, width: 25, height: 25 }, blur: 20 },
        ],
      },
    })
    expect(res.ok()).toBeTruthy()
  })

  test.afterAll(() => cleanupTestProject(projectName))

  test('the frame is 9:16, the picture 4:3 in its middle, and a layer sits in the picture', async ({ page }) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const main = page.locator('[aria-label="Main video layer"]')
    await expect(main).toBeAttached()
    const boxes = await main.evaluate((el) => {
      const rect = (e) => {
        const r = e.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height }
      }
      return { main: rect(el), frame: rect(el.parentElement.parentElement) }
    })
    const { main: picture, frame } = boxes
    expect(frame.w / frame.h).toBeCloseTo(9 / 16, 1)
    expect(picture.w / picture.h).toBeCloseTo(4 / 3, 1)
    expect(picture.w).toBeCloseTo(frame.w, 0)
    expect(picture.y - frame.y).toBeCloseTo(frame.y + frame.h - (picture.y + picture.h), 0)

    const layer = await page.locator('[aria-label^="Overlay video layer"]').first().boundingBox()
    expect(layer.x).toBeCloseTo(picture.x + picture.w / 2, 0)
    expect(layer.y).toBeCloseTo(picture.y + picture.h / 2, 0)
    expect(layer.width).toBeCloseTo(picture.w / 2, 0)
    expect(layer.height).toBeCloseTo(picture.h / 2, 0)
  })
})
