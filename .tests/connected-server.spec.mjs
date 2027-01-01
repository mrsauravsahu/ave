import { test, expect } from '@playwright/test'

// Settings lists several backends but connects to at most one, picked by a radio.

const API = `http://localhost:${process.env.AVE_TEST_API_PORT ?? '3100'}`

test('one server is connected at a time, and Off connects to none', async ({ page }) => {
  await page.goto('/settings')
  const origin = page.getByRole('radio', { name: 'Connect to this origin' })
  const other = page.getByRole('radio', { name: `Connect to ${API}` })
  const off = page.getByRole('radio', { name: 'Off', exact: true })
  await expect(origin).toBeChecked()
  await expect(page.getByText(/^\s*(.* · )?Connected/)).toHaveCount(1)

  // Adding a second one does not take over from a working connection.
  await page.getByLabel('Add a server').fill(API)
  await page.getByLabel('Add a server').press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('0.1.0')).toBeVisible()
  await expect(other).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Add server' }).click()
  await expect(page.getByText(/Not connected, answers/)).toBeVisible()
  await expect(origin).toBeChecked()

  // Picking it moves every request there, and the choice survives a reload.
  const moved = page.waitForRequest((r) => r.url().startsWith(`${API}/api/accounts`))
  await other.click()
  await moved
  await expect(other).toBeChecked()
  await expect(origin).not.toBeChecked()
  await page.reload()
  await expect(other).toBeChecked()

  // Off: no other screen, and no backend is asked for anything.
  await off.click()
  await expect(off).toBeChecked()
  await expect(page.getByRole('link', { name: 'Projects' })).toHaveCount(0)
  const asked = []
  page.on('request', (r) => {
    if (/\/api\//.test(r.url()) && !r.url().includes('/api/device')) asked.push(r.url())
  })
  await page.goto('/projects')
  await expect(page.getByText('No projects yet')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(asked).toEqual([])

  await page.getByRole('link', { name: 'Set up server' }).click()
  await page.getByRole('link', { name: 'Saved servers in Settings' }).click()
  await expect(off).toBeChecked()
  await origin.click()
  await expect(page.getByRole('link', { name: 'Projects' }).first()).toBeVisible()

  // Removing the connected one turns the connection off rather than switching.
  await page.getByRole('button', { name: 'Remove' }).first().click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(origin).toBeChecked()
  await page.getByRole('button', { name: 'Remove' }).first().click()
  await dialog.getByRole('button', { name: 'Remove server' }).click()
  await expect(off).toBeChecked()
  await expect(other).not.toBeChecked()
})

test('with no server answering, the tabs open, server actions are off and setup is offered', async ({ page }) => {
  await page.route('**/api/health', (route) => route.fulfill({ status: 404, body: '' }))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Upload clips' }).first()).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Projects' }).first()).toBeVisible()
  await page.getByRole('link', { name: 'Set up server' }).click()
  await expect(page).toHaveURL(/\/connect$/)
  await expect(page.getByText('Connect your ave server')).toBeVisible()
})
