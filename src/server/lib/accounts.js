import { existsSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import path from 'path'

// Accounts (channels) and what each one posts. They live in .ave.json at the
// repo root, `cache.accounts: [{ account, description }]`. The account list is
// re-derivable from project names; the description is not, so every write here
// keeps the descriptions it finds. AVE_ACCOUNTS_FILE points it elsewhere (tests).
const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const accountsFile = () =>
  process.env.AVE_ACCOUNTS_FILE ? path.resolve(process.env.AVE_ACCOUNTS_FILE) : path.join(REPO_ROOT, '.ave.json')
const projectsDir = () =>
  process.env.AVE_PROJECTS_DIR ? path.resolve(process.env.AVE_PROJECTS_DIR) : path.join(REPO_ROOT, 'projects')

// Project dirs are `yyyy-mm-dd-<account>-<title>`.
const PROJECT_NAME = /^\d{4}-\d{2}-\d{2}-([a-z0-9_]+)-/i
export const ACCOUNT_RE = /^[a-z0-9_]+$/
export const DESCRIPTION_MAX = 500

function readFile() {
  const file = accountsFile()
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf-8'))
  } catch {
    // A corrupt cache is not worth failing a request over — it gets rebuilt.
    return {}
  }
}

/** Stored entries as `{ account, description }`, deduplicated, sorted. */
function storedEntries() {
  const raw = readFile()?.cache?.accounts
  if (!Array.isArray(raw)) return null
  const byName = new Map()
  for (const e of raw) {
    const account = typeof e === 'string' ? e : e?.account
    if (typeof account !== 'string' || !account) continue
    const description = typeof e?.description === 'string' ? e.description : ''
    const style = e?.style && typeof e.style === 'object' ? e.style : byName.get(account)?.style
    byName.set(account, {
      account,
      description: byName.get(account)?.description || description,
      ...(style ? { style } : {}),
    })
  }
  return byName.size ? [...byName.values()].sort((a, b) => a.account.localeCompare(b.account)) : null
}

function writeEntries(entries) {
  const file = readFile()
  const next = {
    ...file,
    cache: {
      ...(file.cache ?? {}),
      accounts: entries.map(({ account, description, style }) => ({
        account,
        ...(description ? { description } : {}),
        ...(style && Object.keys(style).length ? { style } : {}),
      })),
    },
  }
  writeFileSync(accountsFile(), JSON.stringify(next, null, 2) + '\n', 'utf-8')
  return entries
}

/** Accounts seen in project directory names. The slow path, so it is cached. */
function scanAccounts() {
  if (!existsSync(projectsDir())) return []
  const found = new Set()
  for (const entry of readdirSync(projectsDir(), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const m = PROJECT_NAME.exec(entry.name)
    if (m) found.add(m[1].toLowerCase())
  }
  return [...found].sort()
}

/** Merge names into the stored entries without losing a description. */
function withNames(names) {
  const entries = new Map((storedEntries() ?? []).map((e) => [e.account, e]))
  for (const account of names) if (!entries.has(account)) entries.set(account, { account, description: '' })
  return [...entries.values()].sort((a, b) => a.account.localeCompare(b.account))
}

/** Every account with its description. `refresh` rescans project dirs. */
export function listAccounts({ refresh = false } = {}) {
  const stored = storedEntries()
  if (stored && !refresh) return stored
  return writeEntries(withNames(scanAccounts()))
}

/** The account names offered for a new project. */
export function knownAccounts() {
  return listAccounts().map((e) => e.account)
}

/** Remember an account so it is offered before any project uses it. */
export function rememberAccount(account) {
  return writeEntries(withNames([account]))
}

/** Set what an account posts. Creates the account when it is new. */
export function setAccountDescription(account, description) {
  const text = String(description ?? '')
    .trim()
    .slice(0, DESCRIPTION_MAX)
  const entries = withNames([account]).map((e) => (e.account === account ? { ...e, description: text } : e))
  writeEntries(entries)
  return entries.find((e) => e.account === account)
}

/**
 * How this account's ready reels look by default: title / subtitle font, size
 * and shadow (src/server/lib/reels.js normaliseReelStyle). Replaces the whole set.
 */
export function setAccountStyle(account, style) {
  const entries = withNames([account]).map((e) => (e.account === account ? { ...e, style } : e))
  writeEntries(entries)
  return entries.find((e) => e.account === account)
}

/** The account's reel style, or {} when it has none. */
export function accountStyle(account) {
  if (!account) return {}
  return (storedEntries() ?? []).find((e) => e.account === account)?.style ?? {}
}

/** The account a project belongs to, from its `yyyy-mm-dd-<account>-` name. */
export function accountOfProject(project) {
  return PROJECT_NAME.exec(String(project ?? ''))?.[1]?.toLowerCase() ?? null
}

/** What an account posts, or "" when nobody has said. */
export function accountDescription(account) {
  if (!account) return ''
  return (storedEntries() ?? []).find((e) => e.account === account)?.description ?? ''
}

/**
 * The line every edit planner reads about who the edit is for. Empty when the
 * project's account has no description, so prompts stay as they were.
 */
export function accountPromptLines(project) {
  const account = accountOfProject(project)
  const description = accountDescription(account)
  if (!description) return []
  return [
    `Account: @${account} posts ${description}`,
    'Pick moments, pacing and on-screen text that fit what this account posts.',
  ]
}
