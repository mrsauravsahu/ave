// The project chat route over a real HTTP server. The paths that matter are the
// ones the UI leans on and cannot see for itself: a second edit is answered
// rather than queued, a finished run says what it did exactly once, and a
// message mid-run is kept without touching the run.
//
// No model is ever started here. A job is seeded on disk instead, which is all
// `runningGenaiJob` reads, so the test never spawns the CLI.
import { after, afterEach, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = mkdtempSync(path.join(tmpdir(), 'ave-chats-'))
process.env.AVE_PROJECTS_DIR = path.join(root, 'projects')
// A database of its own, dropped at the end: test files run in parallel.
process.env.AVE_CHATS_DB = `ave-test-chats-route-${process.pid}`
const { mongoMissing } = await import('../lib/test-mongo.js')
const skip = await mongoMissing()

const PROJECT = '2026-01-01-test-chat'
const projectDir = path.join(process.env.AVE_PROJECTS_DIR, PROJECT)
const jobsDir = path.join(projectDir, '.ave', 'genai-jobs')

let server, url, chatsDbMod

/** A job as the runner journals it. `pid` alive means it is still going. */
function seedJob(id, job) {
  mkdirSync(jobsDir, { recursive: true })
  writeFileSync(
    path.join(jobsDir, `${id}.json`),
    JSON.stringify({
      id,
      status: 'running',
      instruction: 'cut it',
      vision: false,
      progress: null,
      result: null,
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      pid: process.pid,
      ...job,
    }),
  )
  // settle() reads stdout for the result, so a completed job needs one.
  if (job?.status === 'completed') {
    writeFileSync(path.join(jobsDir, `${id}.out`), JSON.stringify(job.result ?? {}))
  }
}

const api = async (method, p, body) => {
  const r = await fetch(`${url}/api/projects/${PROJECT}/chats${p}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: r.status, body: await r.json() }
}

before(async () => {
  const express = (await import('express')).default
  const router = (await import('./project-chats.js')).default
  chatsDbMod = await import('../lib/chats-db.js')
  const app = express()
  app.use(express.json())
  app.use('/api/projects/:name/chats', router)
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  url = `http://127.0.0.1:${server.address().port}`
})

beforeEach(() => {
  mkdirSync(projectDir, { recursive: true })
  rmSync(jobsDir, { recursive: true, force: true })
})

afterEach(async () => {
  if (skip) return
  const cols = await chatsDbMod.chatsDb()
  await Promise.all(Object.values(cols).map((c) => c.deleteMany({})))
})

test('a project that does not exist is a 404, not a new chat', { skip }, async () => {
  const r = await fetch(`${url}/api/projects/no-such-project/chats`)
  assert.equal(r.status, 404)
})

test('a chat is named after its opening message and keeps it', { skip }, async () => {
  seedJob('job-1', {}) // something already running, so no model is started
  const { status, body } = await api('POST', '', { message: 'a tight 30 second reel' })
  assert.equal(status, 201)
  assert.equal(body.title, 'a tight 30 second reel')
  assert.equal(body.project, PROJECT)
  assert.deepEqual(
    body.messages.map((m) => m.role),
    ['user', 'agent'],
  )
  assert.equal(body.messages[0].text, 'a tight 30 second reel')
})

test('a second request is answered in the chat, not queued behind the first', { skip }, async () => {
  seedJob('job-1', {})
  const { body } = await api('POST', '', { message: 'cut me a reel' })
  assert.match(body.messages[1].text, /already going/)
  // Refused means refused: the chat owns no run of its own.
  assert.equal(body.job, null)
})

test('a message mid-run is kept, and asking the agent again is what gets refused', { skip }, async () => {
  seedJob('job-1', {})
  const { body: chat } = await api('POST', '', { message: 'first' })
  const { status, body } = await api('POST', `/${chat.id}/messages`, { message: 'make it shorter', run: false })
  assert.equal(status, 201)
  assert.deepEqual(
    body.messages.map((m) => m.text),
    ['first', body.messages[1].text, 'make it shorter'],
  )
  assert.match(body.messages[1].text, /already going/)
})

test('a finished run reports what it saved, once, however often the chat is read', { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c1', project: PROJECT, title: 'Chat' })
  seedJob('job-7', {})
  await chatsDbMod.recordJob({ id: 'job-7', chatId: chat.id, kind: 'edit' })
  await chatsDbMod.updateChat(chat.id, { busy: true })

  // The run ends.
  seedJob('job-7', {
    status: 'completed',
    finishedAt: new Date().toISOString(),
    result: { name: 'Reel', summary: '8 clips, 31s', filename: 'edit-1.json' },
  })

  const first = await api('GET', `/${chat.id}`)
  assert.equal(first.body.busy, false)
  assert.deepEqual(
    first.body.messages.map((m) => m.role),
    ['agent'],
  )
  assert.match(first.body.messages[0].text, /Saved "Reel" - 8 clips, 31s/)
  assert.equal(first.body.job.result.filename, 'edit-1.json')

  const second = await api('GET', `/${chat.id}`)
  assert.equal(second.body.messages.length, 1, 'the outcome is reported once, not on every poll')
})

test('a change is reported as unsaved, because that is what it is', { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c6', project: PROJECT, title: 'Chat' })
  seedJob('job-6', {})
  await chatsDbMod.recordJob({ id: 'job-6', chatId: chat.id, kind: 'edit' })
  seedJob('job-6', {
    status: 'completed',
    finishedAt: new Date().toISOString(),
    result: { kind: 'change', applied: true, summary: '6 clips, 22s' },
  })
  const { body } = await api('GET', `/${chat.id}`)
  assert.match(body.messages[0].text, /Changed the timeline open in the editor\. 6 clips, 22s\./)
  assert.match(body.messages[0].text, /Not saved as an edit yet/)
})

test('a failed run says why', { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c2', project: PROJECT, title: 'Chat' })
  seedJob('job-8', {})
  await chatsDbMod.recordJob({ id: 'job-8', chatId: chat.id, kind: 'edit' })
  seedJob('job-8', { status: 'failed', error: 'the model never answered', finishedAt: new Date().toISOString() })
  const { body } = await api('GET', `/${chat.id}`)
  assert.match(body.messages[0].text, /failed: the model never answered/)
})

test('a question is answered in the chat and nothing is said about saving', { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c3', project: PROJECT, title: 'Chat' })
  seedJob('job-9', {})
  await chatsDbMod.recordJob({ id: 'job-9', chatId: chat.id, kind: 'edit' })
  seedJob('job-9', {
    status: 'completed',
    finishedAt: new Date().toISOString(),
    result: { answered: true, answer: 'The cinematic LUT looks flat because the footage is D-Log M.' },
  })
  const { body } = await api('GET', `/${chat.id}`)
  assert.equal(body.messages[0].text, 'The cinematic LUT looks flat because the footage is D-Log M.')
})

test('stopping a chat with no run going is a 409', { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c4', project: PROJECT, title: 'Chat' })
  const { status } = await api('DELETE', `/${chat.id}/job`)
  assert.equal(status, 409)
})

test('chats are listed per project, newest first, and say whether they are running', { skip }, async () => {
  seedJob('job-1', {})
  await api('POST', '', { message: 'one' })
  await api('POST', '', { message: 'two' })
  const { body } = await api('GET', '')
  assert.deepEqual(
    body.chats.map((c) => c.title),
    ['two', 'one'],
  )
  assert.deepEqual(
    body.chats.map((c) => c.running),
    [false, false],
  )
})

test("another project's chat is not reachable through this one", { skip }, async () => {
  const chat = await chatsDbMod.createChat({ id: 'c5', project: 'someone-elses-project', title: 'Chat' })
  const { status } = await api('GET', `/${chat.id}`)
  assert.equal(status, 404)
})

after(async () => {
  server?.close()
  if (!skip) await (await chatsDbMod.chatsDb()).chats.db.dropDatabase()
  await chatsDbMod?.closeChatsDb()
  rmSync(root, { recursive: true, force: true })
})
