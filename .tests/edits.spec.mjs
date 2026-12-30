import { test, expect } from '@playwright/test'
import { generateSolidColorVideo } from './fixtures/videos.mjs'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'
import { uploadVideo } from './fixtures/render.mjs'

// Saved edits: renamed from the project page, and saved over from the editor
// with no questions asked.

test.describe('saved edits', () => {
  test.setTimeout(90000)
  let projectName
  let video
  const api = () => `/api/projects/${encodeURIComponent(projectName)}`
  const state = (extra = {}) => ({
    clips: [{ id: 'm', source: video, inTime: 0, outTime: 2 }],
    textOverlays: [],
    shapes: [],
    audioClips: [],
    showSubtitles: false,
    ...extra,
  })
  const saveEdit = async (request, editName) => {
    const res = await request.post(`${api()}/ave-edits`, { data: state({ name: editName }) })
    expect(res.ok()).toBeTruthy()
    return (await res.json()).filename
  }
  const edits = async (request) => (await request.get(`${api()}/ave-edits`)).json()

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'edits')
    video = (await uploadVideo(request, projectName, await generateSolidColorVideo('red', 2), 'red.mp4')).filename
  })

  test.afterAll(() => cleanupTestProject(projectName))

  test('an edit is renamed from the project page, and the editor reads the new name', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Old name')
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    const row = page
      .locator('div', { hasText: 'Old name' })
      .filter({ has: page.getByRole('button', { name: 'Rename edit' }) })
      .last()
    await row.getByRole('button', { name: 'Rename edit' }).click()
    await page.getByLabel('Edit name').fill('New name')
    await page.getByLabel('Edit name').press('Enter')
    await expect(page.getByText('New name')).toBeVisible()
    await expect(page.getByLabel('Edit name')).toHaveCount(0)
    const saved = (await edits(request)).find((e) => e.filename === filename)
    expect(saved.name).toBe('New name')
    const snapshot = await (await request.get(`${api()}/ave-edit/${encodeURIComponent(filename)}`)).json()
    expect(snapshot.name).toBe('New name')
  })

  const rowOf = (page, label) =>
    page
      .locator('div', { hasText: label })
      .filter({ has: page.getByRole('button', { name: 'Rename edit' }) })
      .last()
  const form = (page) => page.locator('form', { has: page.getByLabel('Edit name') })

  test('the box starts with the current name, and the Save button saves it', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Button name')
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    await rowOf(page, 'Button name').getByRole('button', { name: 'Rename edit' }).click()
    await expect(page.getByLabel('Edit name')).toHaveValue('Button name')
    await page.getByLabel('Edit name').fill('Saved by button')
    await form(page).getByRole('button', { name: 'Save' }).click()
    await expect(page.getByLabel('Edit name')).toHaveCount(0)
    await expect(page.getByText('Saved by button')).toBeVisible()
    expect((await edits(request)).find((e) => e.filename === filename).name).toBe('Saved by button')
  })

  test('an edit with no name starts from the label it shows, and an unchanged box stays unnamed', async ({
    page,
    request,
  }) => {
    const res = await request.post(`${api()}/ave-edits`, { data: state() })
    const { filename } = await res.json()
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    const { epoch } = (await edits(request)).find((e) => e.filename === filename)
    const label = await page.evaluate((t) => new Date(t).toLocaleString(), epoch)
    // Only an unnamed edit shows its date on its own; a named one has it beside the name.
    const row = page
      .locator('span.truncate.font-mono', { hasText: label })
      .locator('xpath=ancestor::div[.//button[@aria-label="Rename edit"]][1]')
    await row.getByRole('button', { name: 'Rename edit' }).click()
    await expect(page.getByLabel('Edit name')).toHaveValue(label)
    await page.getByLabel('Edit name').press('Enter')
    await expect(page.getByLabel('Edit name')).toHaveCount(0)
    expect((await edits(request)).find((e) => e.filename === filename).name).toBeNull()
  })

  test('a failed rename stays open and says why', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Will fail')
    await page.route('**/ave-edits/**', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, json: { error: 'disk full' } })
        : route.continue(),
    )
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    await rowOf(page, 'Will fail').getByRole('button', { name: 'Rename edit' }).click()
    await page.getByLabel('Edit name').fill('Nope')
    await page.getByLabel('Edit name').press('Enter')
    await expect(form(page).getByText('disk full')).toBeVisible()
    await expect(page.getByLabel('Edit name')).toHaveValue('Nope')
    expect((await edits(request)).find((e) => e.filename === filename).name).toBe('Will fail')
  })

  test('escape leaves the name alone', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Keep me')
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    const row = page
      .locator('div', { hasText: 'Keep me' })
      .filter({ has: page.getByRole('button', { name: 'Rename edit' }) })
      .last()
    await row.getByRole('button', { name: 'Rename edit' }).click()
    await page.getByLabel('Edit name').fill('Changed')
    await page.getByLabel('Edit name').press('Escape')
    await expect(page.getByLabel('Edit name')).toHaveCount(0)
    expect((await edits(request)).find((e) => e.filename === filename).name).toBe('Keep me')
  })

  test('renaming refuses an empty name and an unknown edit', async ({ request }) => {
    const filename = await saveEdit(request, 'Named')
    expect(
      (await request.patch(`${api()}/ave-edits/${encodeURIComponent(filename)}`, { data: { name: '  ' } })).status(),
    ).toBe(400)
    expect((await request.patch(`${api()}/ave-edits/edit-1.json`, { data: { name: 'x' } })).status()).toBe(404)
  })

  test('saving a loaded edit saves over it at once, under its name', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Straight save')
    const before = (await edits(request)).length
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor?edit_id=${encodeURIComponent(filename)}`)
    const put = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/ave-edits/'))
    const save = page.getByRole('button', { name: 'Save', exact: true })
    await expect(save).toBeDisabled() // nothing has changed yet
    await page.locator('[data-clip-id]').first().click()
    await page.getByTitle('Mute this clip').click()
    await save.click()
    expect((await put).ok()).toBeTruthy()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('Saved!')).toBeVisible()
    const all = await edits(request)
    expect(all).toHaveLength(before)
    expect(all.find((e) => e.filename === filename).name).toBe('Straight save')
  })

  test('a new edit asks for a name, and a loaded one can still be saved as new', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Original')
    const before = (await edits(request)).length
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor?edit_id=${encodeURIComponent(filename)}`)
    await page.getByRole('button', { name: 'Save as a new edit' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('textbox').fill('A copy')
    await dialog.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Saved!')).toBeVisible()
    const all = await edits(request)
    expect(all).toHaveLength(before + 1)
    expect(all.map((e) => e.name)).toEqual(expect.arrayContaining(['Original', 'A copy']))
  })

  test('on a phone, a loaded edit can also be saved as new', async ({ page, request }) => {
    const filename = await saveEdit(request, 'Phone')
    await page.setViewportSize({ width: 412, height: 880 })
    await page.goto(`/project/${encodeURIComponent(projectName)}/editor?edit_id=${encodeURIComponent(filename)}`)
    await page.getByRole('button', { name: 'Reorder' }).scrollIntoViewIfNeeded()
    const more = page.getByRole('button', { name: 'Save new' })
    await more.scrollIntoViewIfNeeded()
    await expect(more).toBeVisible()
    await more.click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
})
