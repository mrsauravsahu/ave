import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// Plays edits in the editor's preview and watches every animation frame: what
// the main video is at, and which layers are on screen with a picture to show.
// A layer on screen whose video has no frame decoded yet shows its black box;
// a layer missing where the edit has one shows the main track through it.

test.describe.configure({ mode: 'default' })

const FULL = { x: 0, y: 0, width: 100, height: 100 }

/** Start sampling every frame in the page. Read back with `stopSampling`. */
async function startSampling(page) {
  await page.evaluate(() => {
    const samples = []
    window.__samples = samples
    // A video shows nothing from the moment its source is dropped (emptied)
    // until its first frame decodes. Mid-seek it keeps showing the old frame,
    // so a low readyState alone is not a blank picture.
    for (const v of document.querySelectorAll('video')) v.__blank = v.readyState < 2
    document.addEventListener(
      'emptied',
      (e) => {
        e.target.__blank = true
      },
      true,
    )
    document.addEventListener(
      'loadeddata',
      (e) => {
        e.target.__blank = false
      },
      true,
    )
    document.addEventListener(
      'seeked',
      (e) => {
        if (e.target.readyState >= 2) e.target.__blank = false
      },
      true,
    )
    const picture = (v) => !!v && (v.__blank === undefined ? v.readyState >= 2 : !v.__blank)
    const tick = () => {
      const main = document.querySelector('[aria-label="Main video layer"] video')
      const layers = [...document.querySelectorAll('[aria-label^="Overlay video layer"]')]
        .filter((el) => getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0)
        .map((el) => {
          const v = el.querySelector('video')
          return {
            src: decodeURIComponent((v?.currentSrc ?? '').split('/').pop()),
            ready: picture(v),
            t: v?.currentTime ?? 0,
          }
        })
      const held = document.querySelector('[aria-label="Main video layer"] canvas')
      const holding = !!held && getComputedStyle(held).visibility !== 'hidden'
      samples.push({
        t: main?.currentTime ?? -1,
        mainReady: picture(main) || holding,
        mainSrc: decodeURIComponent((main?.currentSrc ?? '').split('/').pop()),
        layers,
      })
      window.__raf = requestAnimationFrame(tick)
    }
    window.__raf = requestAnimationFrame(tick)
  })
}

async function stopSampling(page) {
  return page.evaluate(() => {
    cancelAnimationFrame(window.__raf)
    return window.__samples
  })
}

/** A phone on Wi-Fi: every media request waits, as it does off localhost. */
async function slowNetwork(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 200,
    downloadThroughput: 4e6,
    uploadThroughput: 1e6,
  })
}

async function openEditor(page, request, projectName, state) {
  await slowNetwork(page)
  const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, { data: state })
  expect(res.ok()).toBeTruthy()
  await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
  // Attached, not visible: under a layer that fills the frame it is hidden.
  const main = page.locator('[aria-label="Main video layer"] video')
  await expect(main).toBeAttached()
  await expect.poll(() => main.evaluate((v) => v.readyState)).toBeGreaterThanOrEqual(2)
  // And the layers already on screen: these tests are about what happens as
  // playback moves, not about the first load over a slow network.
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('[aria-label^="Overlay video layer"] video')].every((v) => v.readyState >= 2),
      ),
    )
    .toBe(true)
}

async function playFor(page, ms) {
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await startSampling(page)
  await page.keyboard.press(' ')
  await page.waitForTimeout(ms)
  await page.keyboard.press(' ')
  return stopSampling(page)
}

test.describe('preview playback', () => {
  test.setTimeout(90000)
  let projectName
  const src = {}

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'preview')
    for (const color of ['red', 'green', 'blue', 'yellow']) {
      const file = await generateSolidColorVideo(color, 6)
      src[color] = (await uploadVideo(request, projectName, file, `${color}.mp4`)).filename
    }
  })

  test.afterAll(() => cleanupTestProject(projectName))

  const state = (clips) => ({ clips, textOverlays: [], audioClips: [], showSubtitles: false })

  test('back-to-back layers show a picture on every frame across the change', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 5 },
        {
          id: 'a',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 1.5,
          assembledInTime: 0,
          assembledOutTime: 1.5,
          layout: FULL,
        },
        {
          id: 'b',
          source: src.green,
          track: 1,
          inTime: 0,
          outTime: 2,
          assembledInTime: 1.5,
          assembledOutTime: 3.5,
          layout: FULL,
        },
      ]),
    )
    const samples = (await playFor(page, 3600)).filter((s) => s.t > 0.1 && s.t < 3.4)
    expect(samples.length).toBeGreaterThan(60)
    const bad = samples.filter((s) => !s.layers.some((l) => l.ready))
    expect(bad, 'frames with no layer picture over the main track').toEqual([])
  })

  test('a layer that comes in mid-playback has its picture on its first frame', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 5 },
        {
          id: 'a',
          source: src.blue,
          track: 1,
          inTime: 2,
          outTime: 4,
          assembledInTime: 1.5,
          assembledOutTime: 3.5,
          layout: FULL,
        },
      ]),
    )
    const samples = await playFor(page, 2600)
    const shown = samples.filter((s) => s.layers.length)
    expect(shown.length).toBeGreaterThan(10)
    expect(
      shown.filter((s) => !s.layers.every((l) => l.ready)),
      'layer on screen before it has a frame',
    ).toEqual([])
  })

  test('a layer plays its own source time in step with the main track', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 5 },
        {
          id: 'a',
          source: src.blue,
          track: 1,
          inTime: 2,
          outTime: 5,
          assembledInTime: 0.5,
          assembledOutTime: 3.5,
          layout: FULL,
        },
      ]),
    )
    const samples = (await playFor(page, 3000)).filter((s) => s.t > 1 && s.t < 2.8 && s.layers.length)
    expect(samples.length).toBeGreaterThan(20)
    // Layer time = inTime + (main time - assembledInTime) = main time + 1.5.
    const worst = Math.max(...samples.map((s) => Math.abs(s.layers[0].t - (s.t + 1.5))))
    expect(worst).toBeLessThan(0.2)
  })

  test('main track cuts to another source without a frame of nothing', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm1', source: src.red, inTime: 0, outTime: 1.5 },
        { id: 'm2', source: src.yellow, inTime: 0, outTime: 2 },
      ]),
    )
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const samples = await playFor(page, 2500)
    expect(samples.some((s) => s.mainSrc.startsWith('yellow'))).toBeTruthy()
    expect(
      samples.filter((s) => !s.mainReady),
      'frames with no main picture',
    ).toEqual([])
    expect(errors).toEqual([])
  })

  test('pressing play straight after the page opens does not jump back to the start', async ({ page, request }) => {
    await openEditor(page, request, projectName, state([{ id: 'm', source: src.red, inTime: 0, outTime: 5 }]))
    // No settling wait: the page is still loading its LUT library and fonts.
    const samples = await playFor(page, 1500)
    const times = samples.map((s) => s.t).filter((t) => t > 0)
    const backwards = times.filter((t, i) => i && t < times[i - 1] - 0.05)
    expect(backwards, 'the playhead went backwards while playing').toEqual([])
    expect(Math.max(...times)).toBeGreaterThan(1)
  })

  test('a layer with a fade fades in the preview as it does in the render', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 5 },
        {
          id: 'a',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 2,
          assembledInTime: 0,
          assembledOutTime: 2,
          layout: FULL,
          filters: [{ type: 'transition', kind: 'fade', duration: 0.5 }],
        },
      ]),
    )
    const layer = page.getByRole('button', { name: 'Overlay video layer track 1' })
    // At 0 the fade has not started.
    await expect(layer).toBeAttached()
    expect(await layer.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(0.1)
    const samples = (await playFor(page, 1200)).filter((s) => s.layers.length)
    expect(samples.length).toBeGreaterThan(10)
    // Past the 0.5s fade it is fully in.
    await expect.poll(() => layer.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.95)
  })

  test('a main-track clip with a fade fades through black in the preview', async ({ page, request }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        {
          id: 'a',
          source: src.red,
          inTime: 0,
          outTime: 2,
          filters: [{ type: 'transition', kind: 'fade', duration: 0.5 }],
        },
        { id: 'b', source: src.blue, inTime: 0, outTime: 2 },
      ]),
    )
    const main = page.getByRole('button', { name: 'Main video layer' })
    const opacity = () => main.evaluate((el) => Number(getComputedStyle(el).opacity))
    expect(await opacity()).toBeLessThan(0.1)
    await playFor(page, 1000)
    expect(await opacity()).toBeGreaterThan(0.95)
  })

  test('a layer waits for the main track while it loads another source, instead of jumping back', async ({
    page,
    request,
  }) => {
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm1', source: src.red, inTime: 0, outTime: 1.5 },
        { id: 'm2', source: src.yellow, inTime: 0, outTime: 2.5 },
        {
          id: 'l',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 4,
          assembledInTime: 0,
          assembledOutTime: 4,
          layout: { x: 50, y: 0, width: 50, height: 50 },
        },
      ]),
    )
    const samples = (await playFor(page, 3200)).filter((s) => s.layers.length)
    const times = samples.map((s) => s.layers[0].t)
    const jumpsBack = times.filter((t, i) => i && t < times[i - 1] - 0.05)
    expect(jumpsBack, 'the layer jumped back in its source').toEqual([])
    // And it stays in step: on the yellow clip, assembled time = 1.5 + main time.
    const onSecond = samples.filter((s) => s.mainSrc.startsWith('yellow') && s.mainReady && s.t > 0.3)
    expect(onSecond.length).toBeGreaterThan(20)
    const worst = Math.max(...onSecond.map((s) => Math.abs(s.layers[0].t - (1.5 + s.t))))
    expect(worst).toBeLessThan(0.2)
  })

  test('a layer that fills the frame hides every track under it, and nothing above', async ({ page, request }) => {
    const PIP = { x: 70, y: 70, width: 25, height: 25 }
    await openEditor(
      page,
      request,
      projectName,
      state([
        { id: 'm', source: src.red, inTime: 0, outTime: 5 },
        {
          id: 'full',
          source: src.blue,
          track: 1,
          inTime: 0,
          outTime: 2,
          assembledInTime: 1,
          assembledOutTime: 3,
          layout: FULL,
        },
        {
          id: 'pip',
          source: src.green,
          track: 2,
          inTime: 0,
          outTime: 4,
          assembledInTime: 0,
          assembledOutTime: 4,
          layout: PIP,
        },
        {
          id: 'top',
          source: src.yellow,
          track: 3,
          inTime: 0,
          outTime: 1,
          assembledInTime: 2,
          assembledOutTime: 3,
          layout: FULL,
        },
      ]),
    )
    const shown = () =>
      page.evaluate(() => {
        const vis = (el) => !!el && getComputedStyle(el).visibility !== 'hidden'
        const out = { main: vis(document.querySelector('[aria-label="Main video layer"]')) }
        for (const el of document.querySelectorAll('[aria-label^="Overlay video layer"]')) {
          const name = decodeURIComponent(el.querySelector('video').src.split('/').pop()).replace(/\..*/, '')
          if (el.getAttribute('aria-hidden') !== 'true') out[name] = vis(el)
        }
        return out
      })
    const goTo = async (tc) => {
      await page.getByRole('button', { name: /^\d\d:\d\d:\d\d$/ }).click()
      await page.getByLabel('Go to time or frame').fill(tc)
      await page.getByLabel('Go to time or frame').press('Enter')
    }
    const [green, blue, yellow] = [src.green, src.blue, src.yellow].map((f) => f.replace(/\..*/, ''))
    // Before the full-frame layer: the main track and the picture-in-picture.
    await goTo('00:00:15')
    await expect.poll(shown).toEqual({ main: true, [green]: true })
    // Under it: the main track goes; the picture-in-picture above it stays.
    await goTo('00:01:15')
    await expect.poll(shown).toEqual({ main: false, [blue]: true, [green]: true })
    // A full-frame layer on top of everything hides all of them.
    await goTo('00:02:15')
    await expect.poll(shown).toEqual({ main: false, [blue]: false, [green]: false, [yellow]: true })
  })
})
