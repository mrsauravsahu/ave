import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { projectPath } from '../lib/pipeline.js'
import { readGenaiJob, runningGenaiJob, startGenaiJob, stopGenaiJob } from '../lib/genai-jobs.js'
import {
  ChatsUnavailable,
  addMessage,
  createChat,
  latestJobFor,
  listChats,
  listMessages,
  readChat,
  recordJob,
  runningJobFor,
  setJobState,
  titleFrom,
  updateChat,
} from '../lib/chats-db.js'

// A project's chats. One chat is one conversation with the agent, named after
// what was asked first, and it owns the runs it started.
//
// Two rules the UI depends on. Only one edit runs per project at a time, so a
// second edit request is answered rather than queued behind the first. And a
// chat is never closed to the operator while a run is going: typing while the
// agent works is the point of a chat, so messages are always accepted and only
// *starting another run* is refused.
const router = Router({ mergeParams: true })

// Chats are in MongoDB, so every handler is async. Express 4 does not catch a
// rejected promise itself; this hands it on, and the handler at the end turns
// "Mongo is not there" into a 503 the UI can show.
const route = (fn) => (req, res, next) => fn(req, res).catch(next)

const CLI = path.resolve(import.meta.dirname, '..', '..', 'genai-editor', 'bin', 'genai-editor')

function project(req, res) {
  const { name } = req.params
  if (!existsSync(projectPath(name))) {
    res.status(404).json({ error: 'Project not found' })
    return null
  }
  return name
}

/**
 * What the agent says when a run it started has finished. The chat is the
 * record of the conversation, so the outcome belongs in it as a message, not
 * only in the job's own file: a reload must still show what came back.
 */
function replyFor(job) {
  if (job.status === 'failed') return `That run failed: ${job.error ?? 'no reason given'}`
  const result = job.result ?? {}
  // The CLI's --auto says which of the three it did. An answer moved nothing; a
  // change wrote the working timeline and is not an edit until it is saved.
  if (result.answered) return result.answer ?? 'No answer came back.'
  if (result.kind === 'change') {
    const what = result.summary ? ` ${result.summary}.` : ''
    return `Changed the timeline open in the editor.${what} Not saved as an edit yet - save it in the editor to keep it.`
  }
  const label = result.name ?? 'GenAI edit'
  return result.summary ? `Saved "${label}" - ${result.summary}` : `Saved "${label}".`
}

/** The chat as the UI wants it: its messages, and the run it is waiting on. */
async function withDetail(name, chat) {
  const tracked = (await runningJobFor(chat.id)) ?? (await latestJobFor(chat.id))
  const job = tracked ? readGenaiJob(projectPath(name), tracked.id) : null
  // The job's own record is the truth about whether it is still going; the row
  // here is only the link. Settle the row when the process has moved on, and
  // say so in the chat exactly once - the row's state is what makes it once.
  if (tracked && job && tracked.state === 'running' && job.status !== 'running') {
    await setJobState(tracked.id, job.status)
    await addMessage(chat.id, 'agent', replyFor(job))
    await updateChat(chat.id, { busy: false })
    chat = await readChat(chat.id)
  }
  return { ...chat, messages: await listMessages(chat.id), job: job ?? null }
}

function messageFrom(req, res) {
  const text = String(req.body?.message ?? '').trim()
  if (!text) {
    res.status(400).json({ error: 'message is required' })
    return null
  }
  return text
}

/**
 * Put the instruction to the agent, linking the run to the chat. This is a
 * conversation, not an edit button: the CLI runs with `--auto`, so it reads
 * what was asked and answers a question, changes the open timeline or saves a
 * new edit. Returns the agent's immediate reply when there is nothing to run.
 */
async function startRun(name, chat, instruction) {
  const dir = projectPath(name)
  const running = runningGenaiJob(dir)
  if (running) {
    const reply =
      'A run is already going for this project, and only one runs at a time. I will keep this in the chat; ask again once it finishes.'
    await addMessage(chat.id, 'agent', reply)
    return { started: false, reply }
  }
  if (!existsSync(CLI)) {
    const reply = 'The genai-editor service is not installed, so I cannot work on this.'
    await addMessage(chat.id, 'agent', reply)
    return { started: false, reply }
  }
  // No --vision here: --auto reads the request and decides for itself whether
  // the cut has to be chosen by looking at frames. The operator does not have
  // to know what a vision pass is.
  const args = [name, instruction, '--auto']
  const job = startGenaiJob(dir, {
    cli: CLI,
    args,
    env: { ...process.env, AVE_WRITE: process.env.AVE_WRITE ?? 'file' },
    instruction,
    // What the job record says it started with. The run may still read frames
    // if the intent read calls for it; that is the run's decision, not this one's.
    vision: false,
  })
  await recordJob({ id: job.id, chatId: chat.id, kind: 'edit' })
  await updateChat(chat.id, { busy: true })
  return { started: true, job }
}

// GET /api/projects/:name/chats
router.get(
  '/',
  route(async (req, res) => {
    const name = project(req, res)
    if (!name) return
    const chats = await listChats({ project: name })
    res.json({
      chats: await Promise.all(chats.map(async (c) => ({ ...c, running: Boolean(await runningJobFor(c.id)) }))),
    })
  }),
)

// POST /api/projects/:name/chats — { message } starts a chat on a first
// message and puts it to the agent
router.post(
  '/',
  route(async (req, res) => {
    const name = project(req, res)
    if (!name) return
    const text = messageFrom(req, res)
    if (!text) return
    const chat = await createChat({
      id: `${Date.now()}-${randomBytes(3).toString('hex')}`,
      project: name,
      title: titleFrom(text) || 'Chat',
    })
    await addMessage(chat.id, 'user', text)
    await startRun(name, chat, text)
    res.status(201).json(await withDetail(name, await readChat(chat.id)))
  }),
)

const chatFor = async (req, res, name) => {
  const chat = await readChat(req.params.id)
  if (!chat || chat.project !== name) {
    res.status(404).json({ error: 'Chat not found' })
    return null
  }
  return chat
}

// GET /api/projects/:name/chats/:id
router.get(
  '/:id',
  route(async (req, res) => {
    const name = project(req, res)
    if (!name) return
    const chat = await chatFor(req, res, name)
    if (!chat) return
    res.json(await withDetail(name, chat))
  }),
)

// POST /api/projects/:name/chats/:id/messages — { message, run? }
// Always accepted, even mid-run: the run is not interrupted and the message is
// kept. `run: true` (the default) puts it to the agent, which is where
// one-at-a-time bites.
router.post(
  '/:id/messages',
  route(async (req, res) => {
    const name = project(req, res)
    if (!name) return
    const chat = await chatFor(req, res, name)
    if (!chat) return
    const text = messageFrom(req, res)
    if (!text) return
    await addMessage(chat.id, 'user', text)
    if (req.body?.run !== false) await startRun(name, chat, text)
    res.status(201).json(await withDetail(name, await readChat(chat.id)))
  }),
)

// DELETE /api/projects/:name/chats/:id/job — stop the run this chat is waiting on.
// The run's record and whatever it finished stay on disk, so asking again can
// carry on from them.
router.delete(
  '/:id/job',
  route(async (req, res) => {
    const name = project(req, res)
    if (!name) return
    const chat = await chatFor(req, res, name)
    if (!chat) return
    const tracked = await runningJobFor(chat.id)
    if (!tracked) return res.status(409).json({ error: 'This chat has no run going' })
    stopGenaiJob(projectPath(name), tracked.id)
    await setJobState(tracked.id, 'failed')
    await addMessage(
      chat.id,
      'agent',
      'Stopped. What the run had finished is kept, so asking again carries on from it.',
    )
    await updateChat(chat.id, { busy: false })
    res.json(await withDetail(name, await readChat(chat.id)))
  }),
)

// Mongo down is a 503 with the reason; anything else goes on to Express.
router.use((err, _req, res, next) => {
  if (!(err instanceof ChatsUnavailable)) return next(err)
  res.status(503).json({ error: err.message })
})

export default router
