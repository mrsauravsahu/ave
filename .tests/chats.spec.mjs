import { test, expect } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

// The home page's one input starts a chat, and the chat page shows the agent's
// questions. The API is mocked here so no model runs: which question comes when
// is covered by src/server/lib/chat-agent.test.js.

const CHATS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'library', '.chats')

const agent = (text, extra = {}) => ({ role: 'agent', text, at: '2026-10-31T00:00:00Z', ...extra })
const user = (text) => ({ role: 'user', text, at: '2026-10-31T00:00:00Z' })
const chatWith = (messages, extra = {}) => ({
  id: 'c1',
  busy: false,
  asking: null,
  brief: 'city nights',
  project: null,
  updatedAt: '2026-10-31T00:00:00Z',
  messages,
  ...extra,
})

test.describe('project chat', () => {
  test('the home page has one input for the ask, and it opens the chat', async ({ page }) => {
    let chat = chatWith([user('city nights'), agent('Which account is this for?', { options: ['test'] })], {
      asking: 'account',
    })
    let started = null
    await page.route('**/api/chats', async (route) => {
      started = route.request().postDataJSON()
      await route.fulfill({ status: 201, json: chat })
    })
    await page.route('**/api/chats/c1', (route) => route.fulfill({ json: chat }))

    await page.goto('/')
    const panel = page.locator('section', { hasText: 'Generate a project' })
    await expect(panel.locator('input, textarea')).toHaveCount(1)
    await panel.getByLabel('Describe the video').fill('city nights')
    await panel.getByRole('button', { name: 'Send' }).click()

    await expect(page).toHaveURL(/\/chats\/c1$/)
    expect(started).toEqual({ message: 'city nights' })
    await expect(page.getByText('Which account is this for?')).toBeVisible()
  })

  test('an offered answer sends with one tap, and the page polls while the agent works', async ({ page }) => {
    let chat = chatWith([user('city nights'), agent('Which account is this for?', { options: ['test'] })], {
      asking: 'account',
    })
    let sent = null
    let polls = 0
    await page.route('**/api/chats/c1/messages', async (route) => {
      sent = route.request().postDataJSON()
      chat = chatWith([...chat.messages, user(sent.message)], { busy: true })
      await route.fulfill({ status: 201, json: chat })
    })
    await page.route('**/api/chats/c1', async (route) => {
      if (chat.busy && ++polls > 1) {
        chat = chatWith([...chat.messages, agent('Done.', { project: 'p1' })], { project: 'p1' })
      }
      await route.fulfill({ json: chat })
    })

    await page.goto('/chats/c1')
    await page.getByRole('button', { name: 'test', exact: true }).click()
    expect(sent).toEqual({ message: 'test' })
    await expect(page.getByLabel('Working')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open project' })).toHaveAttribute('href', '/project/p1')
    await expect(page.getByLabel('Working')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'test', exact: true })).toHaveCount(0)
  })

  test('the Chats tab lists chats', async ({ page }) => {
    await page.route('**/api/chats', (route) =>
      route.fulfill({
        json: {
          chats: [
            {
              id: 'c1',
              busy: false,
              asking: 'account',
              brief: 'city nights',
              project: null,
              updatedAt: '2026-10-31T00:00:00Z',
            },
          ],
        },
      }),
    )
    await page.goto('/')
    await page.getByRole('link', { name: 'Chats' }).first().click()
    await expect(page.getByRole('link', { name: /city nights.*needs an answer/ })).toHaveAttribute('href', '/chats/c1')
  })

  test('a chat another server is working on is left alone', async ({ request }) => {
    // The test server shares library/.chats with any other running server.
    const id = `test-${process.pid}-busy`
    const file = path.join(CHATS_DIR, `${id}.json`)
    mkdirSync(CHATS_DIR, { recursive: true })
    writeFileSync(file, JSON.stringify(chatWith([user('x')], { id, busy: true, workerPid: process.pid })))
    try {
      const chat = await (await request.get(`/api/chats/${id}`)).json()
      expect(chat.busy).toBe(true)
      expect(chat.messages).toHaveLength(1)
      expect((await request.post(`/api/chats/${id}/messages`, { data: { message: 'y' } })).status()).toBe(409)
    } finally {
      rmSync(file, { force: true })
    }
  })

  test('a chat whose server is gone says so and can continue', async ({ request }) => {
    const id = `test-${process.pid}-gone`
    const file = path.join(CHATS_DIR, `${id}.json`)
    mkdirSync(CHATS_DIR, { recursive: true })
    writeFileSync(file, JSON.stringify(chatWith([user('x')], { id, busy: true, workerPid: 2 ** 22 + 1 })))
    try {
      const chat = await (await request.get(`/api/chats/${id}`)).json()
      expect(chat.busy).toBe(false)
      expect(chat.messages.at(-1).text).toMatch(/restarted/)
    } finally {
      rmSync(file, { force: true })
    }
  })

  test('the API refuses an empty message and an unknown chat', async ({ request }) => {
    expect((await request.post('/api/chats', { data: { message: '  ' } })).status()).toBe(400)
    expect((await request.get('/api/chats/nothing-here')).status()).toBe(404)
    expect((await request.post('/api/chats/nothing-here/messages', { data: { message: 'x' } })).status()).toBe(404)
    expect((await request.get('/api/chats/..%2F..%2Fpackage')).status()).toBe(404)
  })
})
