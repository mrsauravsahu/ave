import { test, expect } from '@playwright/test'
import { createTestProject, cleanupTestProject } from './fixtures/projects.mjs'

// Text styles are built in the project's settings and saved with the project,
// not with the timeline: an older edit loaded later never reverts them.

test.describe('text presets', () => {
  test.setTimeout(60000)
  let projectName

  test.beforeAll(async ({ request }) => {
    projectName = await createTestProject(request, 'presets')
  })
  test.afterAll(() => cleanupTestProject(projectName))

  const openSettings = async (page) => {
    await page.goto(`/project/${encodeURIComponent(projectName)}`)
    await page.getByRole('button', { name: 'Project settings' }).click()
    await expect(page.getByText('Text styles')).toBeVisible()
  }

  test('a style is created, previewed, saved and reloaded', async ({ page, request }) => {
    await openSettings(page)
    // The built-in Soft shadow is always listed, with nothing to edit or delete.
    await expect(page.getByText('Soft shadow')).toBeVisible()
    await expect(page.getByText('built in')).toBeVisible()

    await page.getByRole('button', { name: 'New style' }).click()
    await page.getByPlaceholder('Style name').fill('Reel title')
    await page.locator('input[type="number"]').first().fill('64')
    await page.locator('[data-slot="button-group"] button').first().click() // bold
    await page.getByRole('checkbox').first().check() // shadow

    // The preview carries the look itself, not a description of it.
    const preview = page.locator('span').filter({ hasText: 'Reel title' }).last()
    await expect(preview).toHaveCSS('font-weight', '700')

    await page.getByRole('button', { name: 'Add style' }).click()
    // The saved row, which is what tells us the write landed.
    await expect(page.getByText('64px bold shadow')).toBeVisible()

    // It belongs to the project, so it is in ave.json and survives a reload.
    await expect
      .poll(
        async () =>
          (await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/text-presets`)).json())
            .textPresets.length,
      )
      .toBe(2)
    const saved = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/text-presets`)).json()
    expect(saved.textPresets[1]).toMatchObject({ name: 'Reel title', size: 64, bold: true, italic: false })
    expect(saved.textPresets[1].shadow).toMatchObject({ enabled: true, dx: -4, dy: 4 })

    await openSettings(page)
    await expect(page.getByText('64px bold shadow')).toBeVisible()
  })

  test('a style is edited and deleted', async ({ page, request }) => {
    await openSettings(page)
    await page.getByRole('button', { name: 'Edit' }).first().click()
    await page.getByPlaceholder('Style name').fill('Lower third')
    await page.getByRole('button', { name: 'Save style' }).click()
    await expect(page.getByText('Lower third')).toBeVisible()

    const edited = await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/text-presets`)).json()
    expect(edited.textPresets).toHaveLength(2)
    expect(edited.textPresets[1].name).toBe('Lower third')

    page.on('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Delete Lower third' }).click()
    await expect(page.getByText('Lower third')).toHaveCount(0)

    await expect
      .poll(
        async () =>
          (await (await request.get(`/api/projects/${encodeURIComponent(projectName)}/text-presets`)).json())
            .textPresets.length,
      )
      .toBe(1)
  })

  test('the built-in soft shadow is listed first and cannot be changed', async ({ request }) => {
    const base = `/api/projects/${encodeURIComponent(projectName)}/text-presets`
    const { textPresets } = await (await request.get(base)).json()
    expect(textPresets[0]).toMatchObject({
      id: 'soft-shadow',
      name: 'Soft shadow',
      builtin: true,
      shadow: { enabled: true, dx: -4, dy: 4, opacity: 0.55, color: '000000' },
    })
    expect((await request.put(`${base}/soft-shadow`, { data: { name: 'x' } })).status()).toBe(403)
    expect((await request.delete(`${base}/soft-shadow`)).status()).toBe(403)
  })
})
