import { Router } from 'express'
import { randomBytes } from 'crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import path from 'path'
import { advance, readWithModel } from '../lib/chat-agent.js'
import { projectPath } from '../lib/pipeline.js'
import { knownAccounts, rememberAccount } from './accounts.js'
import { runGenaiEdit } from './genai.js'
import { startProject } from './projects.js'

// Chats started from the home page, one JSON file each. A message is answered
// in the background and the page polls: planning takes minutes, and a phone
// that sleeps through a long request would otherwise lose the answer.
const CHATS_DIR = path.resolve(import.meta.dirname, '..', '..', '..', 'library', '.chats')
const MAX_MESSAGE = 4000
const validId = (id) => /^[\w-]+$/.test(id)

// A busy chat records the server working on it. It was cut off only if that
// process is gone: a test server or a second dev server reads this folder too,
// and must leave another server's chat alone.
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

const router = Router()

const fileOf = (id) => path.join(CHATS_DIR, `${id}.json`)

function save(chat) {
  mkdirSync(CHATS_DIR, { recursive: true })
  chat.updatedAt = new Date().toISOString()
  writeFileSync(fileOf(chat.id), JSON.stringify(chat, null, 2) + '\n', 'utf-8')
}

function load(id) {
  if (!validId(id) || !existsSync(fileOf(id))) return null
  const chat = JSON.parse(readFileSync(fileOf(id), 'utf-8'))
  if (chat.busy && !alive(chat.workerPid)) {
    chat.busy = false
    chat.messages.push({
      role: 'agent',
      text: 'The server restarted while I was working on this.',
      at: new Date().toISOString(),
      options: ['Try again'],
    })
    save(chat)
  }
  return chat
}

const deps = {
  accounts: knownAccounts,
  rememberAccount,
  extract: (text, accounts) => readWithModel(text, accounts),
  projectExists: (name) => existsSync(projectPath(`${new Date().toISOString().slice(0, 10)}-${name}`)),
  createProject: async (name) => {
    const project = `${new Date().toISOString().slice(0, 10)}-${name}`
    // The chat agent plans the edit, so its projects are AI generated.
    const code = await startProject(project, undefined, '', 'ai')
    if (code) throw new Error(`the project task exited with ${code}`)
    return project
  },
  plan: (project, instruction) => runGenaiEdit(project, [instruction, '--save-edit', '--library']),
  save: async (chat) => save(chat),
}

/** Add the user's message and answer it in the background. */
function take(chat, text) {
  chat.messages.push({ role: 'user', text, at: new Date().toISOString() })
  chat.busy = true
  chat.workerPid = process.pid
  save(chat)
  advance(chat, text, deps)
    .catch((e) => {
      chat.messages.push({
        role: 'agent',
        text: `Something went wrong: ${e.message}`,
        at: new Date().toISOString(),
        options: ['Try again'],
      })
    })
    .finally(() => {
      chat.busy = false
      save(chat)
    })
}

function messageFrom(req, res) {
  const text = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  if (!text) {
    res.status(400).json({ error: 'message is required' })
    return null
  }
  if (text.length > MAX_MESSAGE) {
    res.status(400).json({ error: `message is longer than ${MAX_MESSAGE} characters` })
    return null
  }
  return text
}

// GET /api/chats — newest first, without the messages
router.get('/', (req, res) => {
  if (!existsSync(CHATS_DIR)) return res.json({ chats: [] })
  const chats = readdirSync(CHATS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => load(f.slice(0, -'.json'.length)))
    .filter(Boolean)
    .map(({ id, brief, project, busy, asking, updatedAt }) => ({
      id,
      brief,
      project: project ?? null,
      busy,
      asking: asking ?? null,
      updatedAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  res.json({ chats })
})

// POST /api/chats — { message } starts a chat
router.post('/', (req, res) => {
  const text = messageFrom(req, res)
  if (!text) return
  const now = new Date().toISOString()
  const chat = {
    id: `${Date.now()}-${randomBytes(3).toString('hex')}`,
    createdAt: now,
    updatedAt: now,
    busy: false,
    asking: null,
    brief: null,
    account: null,
    projectName: null,
    project: null,
    messages: [],
  }
  take(chat, text)
  res.status(201).json(chat)
})

// GET /api/chats/:id
router.get('/:id', (req, res) => {
  const chat = load(req.params.id)
  if (!chat) return res.status(404).json({ error: 'Chat not found' })
  res.json(chat)
})

// POST /api/chats/:id/messages — { message }
router.post('/:id/messages', (req, res) => {
  const chat = load(req.params.id)
  if (!chat) return res.status(404).json({ error: 'Chat not found' })
  if (chat.busy) return res.status(409).json({ error: 'Still working on the last message' })
  const text = messageFrom(req, res)
  if (!text) return
  take(chat, text)
  res.status(201).json(chat)
})

export default router
