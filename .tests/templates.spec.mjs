import { test, expect } from '@playwright/test'
import { cleanupTestProject } from './fixtures/projects.mjs'

// A template starts a project at its ratio. YouTube is the default.

test.describe('templates', () => {
  test('the templates are YouTube, the default, and three Reels', async ({ page, request }) => {
    const templates = await (await request.get('/api/projects/templates')).json()
    expect(templates).toEqual([
      { name: 'youtube-16-9', label: '16:9 YouTube video', aspect: '16:9' },
      { name: 'reel', label: 'Reel', aspect: '9:16' },
      { name: 'reels-shorts-16-9', label: '16:9 Reel', aspect: '16:9-in-9:16' },
      { name: 'reels-shorts-4-3', label: '4:3 Reel', aspect: '4:3-in-9:16' },
    ])
    await page.goto('/create')
    const field = page.locator('fieldset', { has: page.locator('legend', { hasText: 'Template' }) })
    await field.getByRole('button', { name: /YouTube/ }).click()
    await expect(field.locator('ul li')).toHaveCount(4)
  })

  test('a project created with no template is a YouTube one', async ({ request }) => {
    test.setTimeout(90000)
    const res = await request.post('/api/projects', {
      data: { name: `test-template-${Math.random().toString(36).slice(2, 8)}` },
    })
    expect(res.ok()).toBeTruthy()
    const { name } = await res.json()
    try {
      await expect
        .poll(
          async () => {
            const r = await request.get(`/api/projects/${encodeURIComponent(name)}/status`)
            return r.ok() ? (await r.json()).aspectRatio : null
          },
          { timeout: 60000 },
        )
        .toBe('16:9')
    } finally {
      await cleanupTestProject(name)
    }
  })

  test('template and default font are separate choices, and both are sent', async ({ page }) => {
    let sent = null
    await page.route('**/api/projects', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      sent = route.request().postDataJSON()
      await route.fulfill({ status: 201, json: { name: '2026-10-31-x' } })
    })
    await page.route('**/project/2026-10-31-x**', (route) => route.fulfill({ status: 200, body: '' }))
    // The machine's own list differs: Georgia is on a Mac, not on most Linux.
    await page.route('**/api/fonts', (route) => route.fulfill({ json: ['Arial', 'Bowlby One', 'Georgia'] }))
    await page.goto('/create')
    const field = (legend) => page.locator('fieldset', { has: page.locator('legend', { hasText: legend }) })
    await expect(field('Template')).toBeVisible()
    const font = field('Default font')
    await expect(font.getByRole('button', { name: 'Bowlby One' }).first()).toBeVisible()

    await field('Template')
      .getByRole('button', { name: /YouTube/ })
      .click()
    await field('Template').getByRole('button', { name: '4:3 Reel' }).click()

    await font.getByRole('button', { name: 'Bowlby One' }).first().click()
    await expect(font.locator('ul').getByRole('button', { name: 'Bowlby One', exact: true })).toHaveCount(1)
    await font.getByPlaceholder('Search fonts').fill('Georgia')
    await font.getByRole('button', { name: 'Georgia', exact: true }).click()
    await expect(font.getByRole('button', { name: 'Georgia' }).first()).toBeVisible()

    await page.locator('input[placeholder="my-video"]').fill('x')
    await page.getByRole('button', { name: 'Create Project' }).click()
    await expect.poll(() => sent).not.toBeNull()
    expect(sent).toMatchObject({ template: 'reels-shorts-4-3', defaultFont: 'Georgia' })
  })

  test('a project is created with its default font, and keeps the built-in without one', async ({ request }) => {
    test.setTimeout(90000)
    const make = async (data) => {
      const res = await request.post('/api/projects', {
        data: { name: `test-font-${Math.random().toString(36).slice(2, 8)}`, ...data },
      })
      expect(res.ok()).toBeTruthy()
      return (await res.json()).name
    }
    const fontOf = async (name) => {
      const r = await request.get(`/api/projects/${encodeURIComponent(name)}/status`)
      if (!r.ok() || (await r.json()).busy) return 'waiting'
      return (await (await request.get(`/api/projects/${encodeURIComponent(name)}/editor`)).json()).defaultFont ?? null
    }
    const chosen = await make({ template: 'default', defaultFont: 'Lexend Giga' })
    const plain = await make({ template: 'default' })
    try {
      await expect.poll(() => fontOf(chosen), { timeout: 60000 }).toBe('Lexend Giga')
      await expect.poll(() => fontOf(plain), { timeout: 60000 }).toBeNull()
    } finally {
      await cleanupTestProject(chosen)
      await cleanupTestProject(plain)
    }
  })

  for (const [template, aspect] of [
    ['youtube-16-9', '16:9'],
    ['reels-shorts-16-9', '16:9-in-9:16'],
    ['reels-shorts-4-3', '4:3-in-9:16'],
  ]) {
    test(`${template} starts a project at ${aspect}`, async ({ request }) => {
      test.setTimeout(90000)
      const slug = `test-template-${Math.random().toString(36).slice(2, 8)}`
      const res = await request.post('/api/projects', { data: { name: slug, template } })
      expect(res.ok()).toBeTruthy()
      const { name } = await res.json()
      try {
        await expect
          .poll(
            async () => {
              const r = await request.get(`/api/projects/${encodeURIComponent(name)}/status`)
              return r.ok() ? (await r.json()).aspectRatio : null
            },
            { timeout: 60000 },
          )
          .toBe(aspect)
      } finally {
        await cleanupTestProject(name)
      }
    })
  }
})
