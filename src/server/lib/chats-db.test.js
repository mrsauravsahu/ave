import { after, test } from 'node:test'
import assert from 'node:assert/strict'

// A database of its own, dropped at the end: test files run in parallel.
process.env.AVE_CHATS_DB = `ave-test-chats-db-${process.pid}`
const { mongoMissing } = await import('./test-mongo.js')
const skip = await mongoMissing()
const {
  addMessage,
  chatsDb,
  closeChatsDb,
  createChat,
  listChats,
  readChat,
  recordJob,
  readJob,
  renameChatsProject,
  runningJobFor,
  setJobState,
  titleFrom,
  updateChat,
} = await import('./chats-db.js')

test('a chat is named after its opening message, and long ones are cut', () => {
  assert.equal(titleFrom('  cut   a  reel '), 'cut a reel')
  assert.equal(titleFrom(''), '')
  assert.equal(titleFrom('x'.repeat(60)).length, 50)
})

test('messages are appended in order and read back with the chat', { skip }, async () => {
  await createChat({ id: 'c1', project: 'p1', title: 'Reel' })
  // Written back to back, usually in the same millisecond: order still holds.
  await addMessage('c1', 'user', 'first')
  await addMessage('c1', 'agent', 'second')
  await addMessage('c1', 'user', 'third')
  assert.deepEqual(
    (await readChat('c1', { withMessages: true })).messages.map((m) => m.text),
    ['first', 'second', 'third'],
  )
})

test('chats are listed per project, and a missing one reads as null', { skip }, async () => {
  await createChat({ id: 'c2', project: 'p2', title: 'Other' })
  await createChat({ id: 'c3', project: null, title: 'Home' })
  assert.deepEqual(
    (await listChats({ project: 'p1' })).map((c) => c.id),
    ['c1'],
  )
  assert.deepEqual(
    (await listChats({ project: null })).map((c) => c.id),
    ['c3'],
  )
  assert.equal((await listChats()).length, 3)
  assert.equal(await readChat('nope'), null)
})

test('a patch keeps the fields it does not name', { skip }, async () => {
  await updateChat('c1', { asking: 'transcribe?' })
  await updateChat('c1', { busy: true })
  const chat = await readChat('c1')
  assert.equal(chat.asking, 'transcribe?')
  assert.equal(chat.busy, true)
  assert.equal(chat.title, 'Reel')
  assert.equal(await updateChat('nope', { busy: true }), null)
})

test('one running job per chat, and finishing it clears the slot', { skip }, async () => {
  await recordJob({ id: 'job-1', chatId: 'c1', kind: 'edit' })
  assert.equal((await runningJobFor('c1')).id, 'job-1')
  await setJobState('job-1', 'done')
  assert.equal(await runningJobFor('c1'), null)
  assert.equal((await readJob('job-1')).state, 'done')
  assert.equal(await readJob('missing'), null)
})

test('a renamed project takes its chats with it', { skip }, async () => {
  await renameChatsProject('p2', 'p2-renamed')
  assert.deepEqual(
    (await listChats({ project: 'p2-renamed' })).map((c) => c.id),
    ['c2'],
  )
  assert.deepEqual(await listChats({ project: 'p2' }), [])
})

after(async () => {
  if (!skip) await (await chatsDb()).chats.db.dropDatabase()
  await closeChatsDb()
})
