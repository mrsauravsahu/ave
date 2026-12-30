import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

test.describe.configure({ mode: 'serial' })

test.describe('multi-track editor', () => {
  let projectName

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'multitrack')
  })

  test.afterAll(() => cleanupTestProject(projectName))

  test('renders main and overlay video layers from saved state', async ({ page, request }) => {
    const [redPath, bluePath] = await Promise.all([
      generateSolidColorVideo('red', 2),
      generateSolidColorVideo('blue', 2),
    ])

    const redUpload = await uploadVideo(request, projectName, redPath, 'red.mp4')
    const blueUpload = await uploadVideo(request, projectName, bluePath, 'blue.mp4')

    const editorState = {
      clips: [
        {
          id: 'clip-main',
          source: redUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 0,
        },
        {
          id: 'clip-overlay',
          source: blueUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 1,
          assembledInTime: 0,
          assembledOutTime: 2,
          layout: { x: 50, y: 0, width: 50, height: 50 },
        },
      ],
      textOverlays: [],
      audioClips: [],
    }

    const saveResponse = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: editorState,
    })
    expect(saveResponse.ok()).toBeTruthy()

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)

    const mainVideo = page.getByRole('button', { name: 'Main video layer' }).locator('video')
    const overlayVideo = page.getByRole('button', { name: 'Overlay video layer track 1' }).locator('video')

    await expect(mainVideo).toBeVisible()
    await expect(overlayVideo).toBeVisible()

    // The overlay should use the layout saved for track 1.
    const overlayContainer = page.getByRole('button', { name: 'Overlay video layer track 1' })
    const overlayStyle = await overlayContainer.evaluate((el) => ({
      left: el.style.left,
      width: el.style.width,
    }))
    expect(overlayStyle.left).toBe('50%')
    expect(overlayStyle.width).toBe('50%')
  })

  test('the timeline runs to the last track, and playback carries on past the main one', async ({ page, request }) => {
    const [redPath, bluePath] = await Promise.all([
      generateSolidColorVideo('red', 2),
      generateSolidColorVideo('blue', 2),
    ])
    const red = await uploadVideo(request, projectName, redPath, 'long-red.mp4')
    const blue = await uploadVideo(request, projectName, bluePath, 'long-blue.mp4')

    // The main track ends at 2s; a layer runs to 4s and text to 5s.
    const state = {
      clips: [
        { id: 'main', source: red.filename, inTime: 0, outTime: 2, track: 0 },
        {
          id: 'layer',
          source: blue.filename,
          inTime: 0,
          outTime: 2,
          track: 1,
          assembledInTime: 2,
          assembledOutTime: 4,
        },
      ],
      textOverlays: [{ id: 'late', text: 'Late text', inTime: 4, outTime: 5 }],
      audioClips: [],
    }
    const saved = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, { data: state })
    expect(saved.ok()).toBeTruthy()

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    const slider = page.locator('[role="slider"][aria-valuemax="5"]')
    await expect(slider).toBeAttached()

    const needle = () => slider.getAttribute('aria-valuenow').then(Number)
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    // Past the main track's end the needle keeps going, up to the last track's end.
    await expect.poll(needle, { timeout: 8000 }).toBeGreaterThan(2)
    await expect.poll(needle, { timeout: 8000 }).toBe(5)
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
    await page.waitForTimeout(500)
    expect(await needle()).toBe(5)
  })

  test('moves a clip to an overlay track via the inspector', async ({ page, request }) => {
    const [redPath, greenPath] = await Promise.all([
      generateSolidColorVideo('red', 4),
      generateSolidColorVideo('green', 2),
    ])

    const redUpload = await uploadVideo(request, projectName, redPath, 'red.mp4')
    const greenUpload = await uploadVideo(request, projectName, greenPath, 'green.mp4')

    // Green is the first clip so moving it to an overlay track freezes its
    // assembled position at 0 and keeps it visible immediately.
    const editorState = {
      clips: [
        {
          id: 'clip-green-main',
          source: greenUpload.filename,
          inTime: 0,
          outTime: 2,
          track: 0,
        },
        {
          id: 'clip-red-main',
          source: redUpload.filename,
          inTime: 0,
          outTime: 4,
          track: 0,
        },
      ],
      textOverlays: [],
      audioClips: [],
    }

    const saveResponse = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: editorState,
    })
    expect(saveResponse.ok()).toBeTruthy()

    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)

    // Select the green clip from the timeline.
    const greenTile = page.locator('[data-clip-id="clip-green-main"]')
    await expect(greenTile).toBeVisible()
    await greenTile.click()
    await page.waitForTimeout(200)

    // Add a video layer so V2 exists, then move the clip to it.
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.getByRole('button', { name: 'Video layer', exact: true }).click()
    await page.waitForTimeout(200)

    const layerSelect = page.locator('select[title="Video layer"]')
    await layerSelect.selectOption('1')
    await page.waitForTimeout(200)

    // After moving to track 1 it should render as an overlay layer at time 0.
    const overlayVideo = page.getByRole('button', { name: 'Overlay video layer track 1' }).locator('video')
    await expect(overlayVideo).toBeVisible()
  })
})

async function uploadVideo(request, projectName, filePath, fileName) {
  const { readFile } = await import('fs/promises')
  const response = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
    multipart: {
      video: {
        name: fileName,
        mimeType: 'video/mp4',
        buffer: await readFile(filePath),
      },
    },
  })
  expect(response.ok()).toBeTruthy()
  return response.json()
}
