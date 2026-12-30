// Chats live in MongoDB: the `ave` database at MONGODB_URL (default
// mongodb://localhost:27017/ave; `docker compose up -d mongo` from the ave
// root). They used to be a SQLite file at the ave root (chats.sqlite) and
// before that a JSON file per chat under library/.chats.
//
// A chat is a document in `projectChats`, a message one in `chatMessages`, and
// the run a chat started one in `chatJobs`, pointing back at it. The names
// keep clear of `chats`, which src/genai-editor/db.js uses for the CLI
// --chat agent's own history in the same database.
//
// Every call is async. When Mongo cannot be reached a call rejects with a
// ChatsUnavailable error; the chat routes answer 503 for it rather than
// keeping chats in memory, where they would vanish on restart.

import { MongoClient } from 'mongodb'

const url = () => process.env.MONGODB_URL || 'mongodb://localhost:27017/ave'
const dbName = () => process.env.AVE_CHATS_DB || new URL(url()).pathname.replace(/^\//, '') || 'ave'

export class ChatsUnavailable extends Error {
  constructor(cause) {
    super(`Chats need MongoDB at ${url()} (docker compose up -d mongo): ${cause.message}`)
    this.name = 'ChatsUnavailable'
  }
}

let client = null
let ready = null

/** The three collections, connecting (and indexing) on first use. */
export function chatsDb() {
  ready ??= (async () => {
    try {
      // Fail fast: a chat request should not hang for the driver's 30s default.
      client = await MongoClient.connect(url(), { maxPoolSize: 5, serverSelectionTimeoutMS: 2000 })
      const db = client.db(dbName())
      const cols = {
        chats: db.collection('projectChats'),
        messages: db.collection('chatMessages'),
        jobs: db.collection('chatJobs'),
      }
      await Promise.all([
        cols.chats.createIndex({ project: 1, updatedAt: -1 }),
        cols.messages.createIndex({ chatId: 1, seq: 1 }),
        cols.jobs.createIndex({ chatId: 1, createdAt: -1 }),
      ])
      return cols
    } catch (err) {
      // Try again on the next call: Mongo may simply not be up yet.
      ready = null
      await client?.close().catch(() => {})
      client = null
      throw new ChatsUnavailable(err)
    }
  })()
  return ready
}

/** Close the connection (tests, shutdown). The next call reconnects. */
export async function closeChatsDb() {
  const c = client
  client = null
  ready = null
  await c?.close()
}

/** A chat's name, taken from its opening message: enough to tell chats apart. */
export function titleFrom(text) {
  const line = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!line) return ''
  return line.length <= 48 ? line : `${line.slice(0, 47)}…`.replace('…', '...')
}

const iso = () => new Date().toISOString()

/** A stored chat as callers see it: its own fields, then whatever state it carries. */
const chatOf = (d) =>
  !d
    ? null
    : {
        id: d._id,
        project: d.project ?? null,
        title: d.title,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        busy: d.busy === true,
        ...(d.state ?? {}),
      }

const jobOf = (d) =>
  !d
    ? null
    : { id: d._id, chatId: d.chatId, kind: d.kind, state: d.state, createdAt: d.createdAt, updatedAt: d.updatedAt }

/** Start a chat. `project` is null for one that has not picked a project yet. */
export async function createChat({ id, project = null, title, state = {} }) {
  const { chats } = await chatsDb()
  const now = iso()
  await chats.insertOne({
    _id: id,
    project,
    title: title || 'Chat',
    createdAt: now,
    updatedAt: now,
    busy: false,
    state,
  })
  return readChat(id)
}

export async function readChat(id, { withMessages = false } = {}) {
  const { chats } = await chatsDb()
  const chat = chatOf(await chats.findOne({ _id: id }))
  if (chat && withMessages) chat.messages = await listMessages(id)
  return chat
}

/** Chats newest first. `project` narrows to one project; null means chats with none. */
export async function listChats({ project = undefined, limit = 100 } = {}) {
  const { chats } = await chatsDb()
  const filter = project === undefined ? {} : { project }
  return (await chats.find(filter).sort({ updatedAt: -1 }).limit(limit).toArray()).map(chatOf)
}

export async function listMessages(chatId) {
  const { messages } = await chatsDb()
  return (await messages.find({ chatId }).sort({ seq: 1 }).toArray()).map((m) => ({
    role: m.role,
    text: m.text,
    at: m.at,
  }))
}

// Messages are ordered by `seq`, not by time: two in the same millisecond (a
// reply written straight after the question) must still come back in order.
let lastSeq = 0
const nextSeq = () => (lastSeq = Math.max(lastSeq + 1, Date.now() * 1000))

export async function addMessage(chatId, role, text, at = iso()) {
  const { messages } = await chatsDb()
  await messages.insertOne({ chatId, role, text, at, seq: nextSeq() })
  await touch(chatId)
}

/** Patch a chat's own fields. Anything not named is left as it was. */
export async function updateChat(id, patch = {}) {
  const { chats } = await chatsDb()
  const { project, title, busy, ...rest } = patch
  const set = { updatedAt: iso() }
  if (project !== undefined) set.project = project
  if (title !== undefined) set.title = title
  if (busy !== undefined) set.busy = Boolean(busy)
  for (const [k, v] of Object.entries(rest)) set[`state.${k}`] = v
  const { matchedCount } = await chats.updateOne({ _id: id }, { $set: set })
  return matchedCount ? readChat(id) : null
}

/** Move every chat of a project to its new name (a reel project renamed). */
export async function renameChatsProject(from, to) {
  const { chats } = await chatsDb()
  await chats.updateMany({ project: from }, { $set: { project: to } })
}

async function touch(id) {
  const { chats } = await chatsDb()
  await chats.updateOne({ _id: id }, { $set: { updatedAt: iso() } })
}

// --- jobs -------------------------------------------------------------------
// The run a chat started. Kept here rather than only in the project's job dir
// so a chat can say what it is working on without scanning the filesystem.

export async function recordJob({ id, chatId, kind, state = 'running' }) {
  const { jobs } = await chatsDb()
  const now = iso()
  await jobs.updateOne(
    { _id: id },
    { $set: { chatId, kind, state, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  )
  return readJob(id)
}

export async function readJob(id) {
  const { jobs } = await chatsDb()
  return jobOf(await jobs.findOne({ _id: id }))
}

export async function setJobState(id, state) {
  const { jobs } = await chatsDb()
  await jobs.updateOne({ _id: id }, { $set: { state, updatedAt: iso() } })
  return readJob(id)
}

/** The run a chat is waiting on, or null. One at a time is the rule. */
export async function runningJobFor(chatId) {
  const { jobs } = await chatsDb()
  return jobOf(await jobs.findOne({ chatId, state: 'running' }, { sort: { createdAt: -1 } }))
}

/** The last run a chat started, whatever its state. Null when it started none. */
export async function latestJobFor(chatId) {
  const { jobs } = await chatsDb()
  return jobOf(await jobs.findOne({ chatId }, { sort: { createdAt: -1 } }))
}
