import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'

const dir = mkdtempSync(path.join(tmpdir(), 'ave-accounts-'))
process.env.AVE_ACCOUNTS_FILE = path.join(dir, 'ave.json')
process.env.AVE_PROJECTS_DIR = path.join(dir, 'projects')
mkdirSync(path.join(dir, 'projects', '2026-01-01-ridesahu-first'), { recursive: true })

const { accountDescription, accountOfProject, accountPromptLines, knownAccounts, listAccounts, setAccountDescription } =
  await import('./accounts.js')

test('old string and object entries are read, descriptions default to empty', () => {
  writeFileSync(
    process.env.AVE_ACCOUNTS_FILE,
    JSON.stringify({ cache: { accounts: ['b', { account: 'a' }] }, other: 1 }),
  )
  assert.deepEqual(listAccounts(), [
    { account: 'a', description: '' },
    { account: 'b', description: '' },
  ])
})

test('a description is stored with the account and survives a rescan', () => {
  setAccountDescription('a', '  ride vlogs  ')
  assert.equal(accountDescription('a'), 'ride vlogs')
  const after = listAccounts({ refresh: true })
  assert.deepEqual(
    after.map((e) => e.account),
    ['a', 'b', 'ridesahu'],
  )
  assert.equal(after[0].description, 'ride vlogs')
  assert.equal(JSON.parse(readFileSync(process.env.AVE_ACCOUNTS_FILE, 'utf-8')).other, 1, 'other keys kept')
  assert.deepEqual(knownAccounts(), ['a', 'b', 'ridesahu'])
})

test("the prompt line comes from the project's account, and is empty without a description", () => {
  assert.equal(accountOfProject('2026-11-30-a-reels-x'), 'a')
  assert.match(accountPromptLines('2026-11-30-a-reels-x')[0], /@a posts ride vlogs/)
  assert.deepEqual(accountPromptLines('2026-11-30-b-reels-x'), [])
  assert.deepEqual(accountPromptLines('not-a-project'), [])
})
