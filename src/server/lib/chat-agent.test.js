import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptDetails, accountFromAnswer, advance, detailsFromText, slugify, suggestName } from './chat-agent.js'

// Two stand-in handles. The fixtures hand the list to the code under test,
// so these need not be anyone's real account; "test" is the one .ave.json ships.
const ACCOUNTS = ['test', 'testalt']

function harness({ read = {}, exists = () => false, plan = async () => ({ title: 'Cut' }), create } = {}) {
  const calls = { created: [], planned: [], remembered: [] }
  const deps = {
    accounts: () => ACCOUNTS,
    rememberAccount: (a) => calls.remembered.push(a),
    extract: async () => read,
    projectExists: exists,
    createProject:
      create ??
      (async (name) => {
        calls.created.push(name)
        return `2026-10-31-${name}`
      }),
    plan: async (project, instruction) => {
      calls.planned.push([project, instruction])
      return plan()
    },
    save: async () => {},
  }
  const chat = { messages: [], asking: null, brief: null, account: null, projectName: null, project: null }
  const send = (text) => {
    chat.messages.push({ role: 'user', text })
    return advance(chat, text, deps)
  }
  return { chat, send, calls, last: () => chat.messages.at(-1) }
}

test('asks for the account, then the name, then creates the project and plans the first ask', async () => {
  const { chat, send, calls, last } = harness()
  await send('a montage of city nights')
  assert.equal(chat.asking, 'account')
  assert.deepEqual(last().options, ACCOUNTS)
  assert.deepEqual(calls.created, [])

  await send('test')
  assert.equal(chat.asking, 'projectName')
  assert.deepEqual(last().options, ['a-montage-of-city-nights'])

  await send('City Nights')
  assert.equal(chat.asking, null)
  assert.deepEqual(calls.created, ['test-city-nights'])
  assert.deepEqual(calls.planned, [['2026-10-31-test-city-nights', 'a montage of city nights']])
  assert.equal(last().project, chat.project)
})

test('does not ask for what the first message gave', async () => {
  const { chat, send, calls } = harness({ read: { account: 'testalt', projectName: 'cafe-run' } })
  await send('cafe run for testalt')
  assert.equal(chat.asking, null)
  assert.deepEqual(calls.created, ['testalt-cafe-run'])
})

test('asks only for what is missing', async () => {
  const { chat, send } = harness({ read: { account: 'testalt', projectName: null } })
  await send('cafe run for testalt')
  assert.equal(chat.asking, 'projectName')
})

test('a bad account answer asks again, and a new account is accepted and remembered', async () => {
  const { chat, send, calls } = harness({ read: { projectName: 'x' } })
  await send('something')
  await send('not an account name')
  assert.equal(chat.asking, 'account')
  assert.deepEqual(calls.created, [])
  await send('@newchannel')
  assert.deepEqual(calls.remembered, ['newchannel'])
  assert.deepEqual(calls.created, ['newchannel-x'])
})

test('a name already taken today asks for another instead of failing', async () => {
  const { chat, send, calls } = harness({
    read: { account: 'test', projectName: 'taken' },
    exists: (n) => n.endsWith('-taken'),
  })
  await send('something')
  assert.equal(chat.asking, 'projectName')
  assert.match(chat.messages.at(-1).text, /already a project called taken/)
  await send('fresh')
  assert.deepEqual(calls.created, ['test-fresh'])
})

test('a failed plan offers a retry that runs the same ask, and a later message is a new take', async () => {
  let fail = true
  const { chat, send, calls, last } = harness({
    read: { account: 'test', projectName: 'p' },
    plan: async () => {
      if (fail) throw new Error('model down')
      return {}
    },
  })
  await send('first ask')
  assert.match(last().text, /model down/)
  assert.deepEqual(last().options, ['Try again'])
  fail = false
  await send('Try again')
  await send('make it shorter')
  assert.deepEqual(
    calls.planned.map((p) => p[1]),
    ['first ask', 'first ask', 'make it shorter'],
  )
  assert.deepEqual(calls.created.length, 1)
  assert.equal(chat.asking, null)
})

test('a failed create can be retried without losing the ask', async () => {
  let fail = true
  const planned = []
  const { chat, send, last } = harness({
    read: { account: 'test', projectName: 'p' },
    create: async (name) => {
      if (fail) throw new Error('disk full')
      planned.push(name)
      return `d-${name}`
    },
  })
  await send('the ask')
  assert.match(last().text, /disk full/)
  fail = false
  await send('Try again')
  assert.equal(chat.brief, 'the ask')
  assert.deepEqual(planned, ['test-p'])
})

test('the model cannot invent details the message does not say', () => {
  const text = 'a montage for testalt'
  assert.deepEqual(acceptDetails(text, { account: 'test', projectName: 'great-edit' }, ACCOUNTS), {
    account: null,
    projectName: null,
  })
  assert.deepEqual(acceptDetails(text, { account: 'testalt', projectName: 'montage' }, ACCOUNTS), {
    account: 'testalt',
    projectName: 'montage',
  })
  assert.deepEqual(acceptDetails('for madeup', { account: 'madeup' }, ACCOUNTS), { account: null, projectName: null })
})

test('plain reading finds a known account and an explicit name', () => {
  assert.deepEqual(detailsFromText('Trip edit for @Test called "Goa Trip"', ACCOUNTS), {
    account: 'test',
    projectName: 'goa-trip',
  })
  assert.deepEqual(detailsFromText('a montage of city nights', ACCOUNTS), { account: null, projectName: null })
})

test('answers and names are cleaned', () => {
  assert.equal(accountFromAnswer('use testalt please', ACCOUNTS), 'testalt')
  assert.equal(accountFromAnswer('two words', ACCOUNTS), null)
  assert.equal(slugify('  Goa Trip! '), 'goa-trip')
  assert.equal(suggestName('!!!'), 'library-edit')
})

test('a plan that only answers says the answer, not that an edit was saved', async () => {
  const { send, last } = harness({
    read: { account: 'test', projectName: 'p' },
    plan: async () => ({ answered: true, answer: 'This timeline has no subtitles.' }),
  })
  await send('first ask')
  assert.equal(last().text, 'This timeline has no subtitles.')
})
