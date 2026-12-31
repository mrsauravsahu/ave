import { test, expect } from '@playwright/test'
import { readFile } from 'fs/promises'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// A subtitle line edits like a text overlay: retyped on the frame, trimmed by
// its edges, moved by its body, split at the needle and deleted. The changes
// live in the edit; the transcript stays as it was.

test.describe.configure({ mode: 'default' })

const SRT = `1
00:00:00,500 --> 00:00:01,500
hello there

2
00:00:02,000 --> 00:00:03,000
second line
`

// 16 back-to-back quarter-second words from each start time.
function wordSrt(starts) {
  const ts = (t) => {
    const ms = Math.round(t * 1000)
    const p = (n, l = 2) => String(n).padStart(l, '0')
    return `00:${p(Math.floor(ms / 60000))}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
  }
  let n = 0
  return starts
    .flatMap((s) =>
      Array.from({ length: 16 }, (_, i) => `${++n}\n${ts(s + i * 0.25)} --> ${ts(s + (i + 1) * 0.25)}\nw${n}\n`),
    )
    .join('\n')
}

test.describe('subtitle editing', () => {
  test.setTimeout(60000)
  let projectName
  let video
  let long

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'subs')
    video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 4), 'red.mp4')).filename
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/srt/${encodeURIComponent(video)}`, {
      data: { content: SRT },
    })
    expect(res.ok()).toBeTruthy()
    // A minute of video with a word-level transcript: two phrases of 16 words,
    // a quarter second each.
    long = (await uploadVideo(request, projectName, await generateSolidColorVideo('green', 60), 'long.mp4')).filename
    const res2 = await request.put(`/api/projects/${encodeURIComponent(projectName)}/srt/${encodeURIComponent(long)}`, {
      data: { content: wordSrt([10, 30]) },
    })
    expect(res2.ok()).toBeTruthy()
  })

  test.afterAll(() => cleanupTestProject(projectName))

  async function open(page, request) {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c', source: video, inTime: 0, outTime: 4 }],
        textOverlays: [],
        audioClips: [],
        showSubtitles: true,
      },
    })
    expect(res.ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(line(page, '500')).toBeVisible()
    await page.waitForLoadState('networkidle')
  }

  const line = (page, key) => page.locator(`[data-sel-key="sub:c|${key}"]`)
  // Selecting a line parks the needle on its leading edge, which scrolls the
  // strip under the pointer. So the tap that opens the inline editor is the
  // second one, once the strip has settled - as it is on a real double tap.
  const openLine = async (locator) => {
    await locator.click()
    await locator.dblclick()
  }
  const subs = (page) => page.locator('[data-sel-key^="sub:"]')

  test('double tap types into the line on the frame; the transcript is left alone', async ({ page, request }) => {
    await open(page, request)
    await openLine(line(page, '500'))
    const onFrame = page.locator('[data-subtitle-text]')
    await expect(onFrame).toHaveAttribute('contenteditable', 'true')
    await page.keyboard.type('Hi there')
    await page.keyboard.press('Escape')
    await expect(line(page, '500')).toContainText('Hi there')
    await expect(onFrame).toHaveText('Hi there')
    const srt = await (
      await request.get(`/api/projects/${encodeURIComponent(projectName)}/srt/${encodeURIComponent(video)}`)
    ).text()
    expect(srt).toContain('hello there')
    // Undo puts the words back.
    await page.locator('body').click({ position: { x: 1, y: 1 } })
    await page.keyboard.press('ControlOrMeta+z')
    await expect(line(page, '500')).toContainText('hello there')
  })

  test('text typed into one line stays out of the lines after it', async ({ page, request }) => {
    await open(page, request)
    const onFrame = page.locator('[data-subtitle-text]')
    await openLine(line(page, '500'))
    await page.keyboard.type('In')
    await page.keyboard.press('Escape')
    await expect(onFrame).toHaveText('In')

    // The next line reads as itself, on the frame and once edited.
    const ruler = page.locator('[data-testid="ruler"]')
    const box = await ruler.boundingBox()
    const seek = (seconds) => ruler.click({ position: { x: (box.width * seconds) / 4, y: 5 } })
    await seek(2.5)
    await expect(onFrame).toHaveText('second line')
    await openLine(line(page, '2000'))
    await expect(onFrame).toHaveText('second line')
    await page.keyboard.type('Two')
    await page.keyboard.press('Escape')
    await expect(line(page, '2000')).toContainText('Two')
    await expect(line(page, '500')).toContainText('In')
    await expect(line(page, '2000')).not.toContainText('In')

    // And back again.
    await seek(1)
    await expect(onFrame).toHaveText('In')
  })

  // Each of these leaves text nodes in the element that Svelte does not own. The
  // words stayed on the frame in front of or under every later line, and editing
  // one of those lines saved them onto it.
  for (const [how, edit, typed] of [
    [
      'clearing it first',
      async (page) => {
        await page.keyboard.press('Backspace')
        await page.keyboard.type('In')
      },
      'In',
    ],
    ['pasting', (page) => page.evaluate(() => document.execCommand('insertText', false, 'In')), 'In'],
    [
      'a new line',
      async (page) => {
        await page.keyboard.press('End')
        await page.keyboard.press('Enter')
        await page.keyboard.type('In')
      },
      'In',
    ],
  ]) {
    test(`an edit made by ${how} stays on its own line`, async ({ page, request }) => {
      await open(page, request)
      const onFrame = page.locator('[data-subtitle-text]')
      await openLine(line(page, '500'))
      await edit(page)
      await page.keyboard.press('Escape')
      await expect(onFrame).toContainText(typed)

      const ruler = page.locator('[data-testid="ruler"]')
      const box = await ruler.boundingBox()
      await ruler.click({ position: { x: (box.width * 2.5) / 4, y: 5 } })
      await expect(onFrame).toHaveText('second line')

      await openLine(line(page, '2000'))
      await page.keyboard.press('Escape')
      await expect(line(page, '2000')).toContainText('second line')
      await expect(line(page, '2000')).not.toContainText('In')
    })
  }

  test('moving the needle off a line being typed in keeps the words on that line', async ({ page, request }) => {
    await open(page, request)
    const onFrame = page.locator('[data-subtitle-text]')
    await openLine(line(page, '500'))
    await page.keyboard.type('In')

    const ruler = page.locator('[data-testid="ruler"]')
    const box = await ruler.boundingBox()
    await ruler.click({ position: { x: (box.width * 2.5) / 4, y: 5 } })

    await expect(line(page, '500')).toContainText('In')
    await expect(line(page, '2000')).toContainText('second line')
    await expect(onFrame).toHaveText('second line')
    await expect(onFrame).not.toHaveAttribute('contenteditable', 'true')
  })

  test('the edges trim the line and the body moves it', async ({ page, request }) => {
    await open(page, request)
    const l = line(page, '500')
    await l.click()
    const before = await l.boundingBox()
    const handle = l.locator('[data-trim="out"]')
    const h = await handle.boundingBox()
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(h.x + h.width / 2 - before.width / 2, h.y + h.height / 2, { steps: 5 })
    await page.mouse.up()
    const trimmed = await l.boundingBox()
    expect(trimmed.width).toBeLessThan(before.width * 0.75)
    expect(Math.abs(trimmed.x - before.x)).toBeLessThan(2)

    const body = { x: trimmed.x + trimmed.width / 2, y: trimmed.y + trimmed.height / 2 }
    await page.mouse.move(body.x, body.y)
    await page.mouse.down()
    await page.mouse.move(body.x + 60, body.y, { steps: 5 })
    await page.mouse.up()
    const moved = await l.boundingBox()
    expect(moved.x - trimmed.x).toBeGreaterThan(40)
    expect(Math.abs(moved.width - trimmed.width)).toBeLessThan(2)
  })

  test('split cuts the line in two at the needle, and delete removes one', async ({ page, request }) => {
    await open(page, request)
    // Selecting the line parks the needle on its leading edge, so the needle is
    // moved into the middle of the line AFTER picking it, not before.
    await line(page, '2000').click()
    await page.getByRole('button', { name: /^\d\d:\d\d:\d\d$/ }).click()
    await page.getByLabel('Go to time or frame').fill('00:02:15')
    await page.getByLabel('Go to time or frame').press('Enter')
    await page.getByRole('button', { name: 'Split', exact: true }).click()
    await expect(subs(page)).toHaveCount(3)
    await expect(subs(page).filter({ hasText: 'second line' })).toHaveCount(2)

    await line(page, '500').click()
    await page.getByTitle('Delete this subtitle').click()
    await expect(line(page, '500')).toHaveCount(0)
    await expect(subs(page)).toHaveCount(2)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(line(page, '500')).toHaveCount(1)
  })

  test('zoomed out, short words share a tile instead of drawing over each other', async ({ page, request }) => {
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [{ id: 'c', source: long, inTime: 0, outTime: 60 }],
        textOverlays: [],
        audioClips: [],
        showSubtitles: true,
      },
    })
    expect(res.ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(page.locator('[data-sub-group]').first()).toBeVisible()
    await page.waitForLoadState('networkidle')

    const tiles = async () => {
      const boxes = await subs(page).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { x: r.left, right: r.right, n: Number(el.dataset.subGroup ?? 1) }
        }),
      )
      return boxes.sort((a, b) => a.x - b.x)
    }
    const noOverlap = (boxes) => boxes.every((b, i) => !i || b.x >= boxes[i - 1].right - 0.5)

    // Two phrases, a pause between them: a few tiles, none over another, and
    // every word in one of them.
    const out = await tiles()
    expect(noOverlap(out)).toBe(true)
    expect(out.length).toBeLessThan(10)
    expect(out.reduce((sum, b) => sum + b.n, 0)).toBe(32)
    expect(await page.locator('[data-sel-key="sub:c|10000"]').getAttribute('data-sel-keys')).toContain('sub:c|10250')

    // Double tap a tile: the timeline zooms in until its words come apart.
    await openLine(page.locator('[data-sel-key="sub:c|10000"]'))
    await expect(page.locator('[data-sel-key="sub:c|10000"]:not([data-sub-group])')).toBeVisible()
    await expect(page.locator('[data-sel-key="sub:c|10250"]:not([data-sub-group])')).toBeVisible()
    expect(noOverlap(await tiles())).toBe(true)
  })

  test("reset puts every clip's subtitles back to its own transcript", async ({ page, request }) => {
    // A clip carrying the three kinds of subtitle change: a line reworded, a
    // line moved, and a line of the edit's own.
    const res = await request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
      data: {
        clips: [
          {
            id: 'c',
            source: video,
            inTime: 0,
            outTime: 4,
            subtitleEdits: { 500: { text: 'reworded' }, 2000: { removed: true } },
            subtitleShifts: { 500: 0.2 },
            subtitleAdded: [{ id: 'extra', start: 3.0, end: 3.5, text: 'added line' }],
          },
        ],
        textOverlays: [],
        audioClips: [],
        showSubtitles: true,
      },
    })
    expect(res.ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(line(page, '500')).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('reworded').first()).toBeVisible()

    await page.getByRole('button', { name: 'Subtitles', exact: true }).click()
    await page.getByTitle(/Put every clip.s subtitles back/).click()
    await page
      .getByRole('dialog', { name: 'Reset subtitles from the source?' })
      .getByRole('button', { name: 'Reset' })
      .click()

    // The transcript's own lines are back, including the one that was removed.
    await expect(line(page, '500')).toBeVisible()
    await expect(line(page, '2000')).toBeVisible()
    await expect(page.getByText('reworded')).toHaveCount(0)
    await expect(page.getByText('added line')).toHaveCount(0)

    await expect
      .poll(async () => {
        const state = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/editor`)).json()
        const clip = state.clips[0]
        return [clip.subtitleEdits, clip.subtitleShifts, clip.subtitleAdded]
      })
      .toEqual([undefined, undefined, undefined])

    // The transcript itself was never touched.
    const srt = await (
      await request.get(`/api/projects/${encodeURIComponent(projectName)}/srt/${encodeURIComponent(video)}`)
    ).text()
    expect(srt).toContain('hello there')
    expect(srt).toContain('second line')
  })

  test('Export Subtitles in timeline downloads only what the timeline plays', async ({ page, request }) => {
    const put = (clips) =>
      request.put(`/api/projects/${encodeURIComponent(projectName)}/editor`, {
        data: { clips, textOverlays: [], audioClips: [], showSubtitles: true },
      })
    // The second line first, reworded; the first line is cut away.
    const clip = { source: video, subtitleEdits: { 2000: { text: 'changed here' } } }
    expect((await put([{ ...clip, id: 'c', inTime: 1.8, outTime: 3.5 }])).ok()).toBeTruthy()
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor`)
    await expect(line(page, '2000')).toBeVisible()
    await page.getByRole('button', { name: 'Subtitle layer 1 options' }).click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export Subtitles in timeline' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.srt$/)
    expect(await readFile(await file.path(), 'utf-8')).toBe('1\n00:00:00,200 --> 00:00:01,200\nchanged here\n')
  })
})
