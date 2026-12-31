// The project chat: one ask from the home page becomes a new project with a
// planned edit, and the agent asks for whatever it was not told.
//
// The code, not the model, decides what is missing and when to ask. The model
// only helps read the first message, and what it returns is kept only if the
// message really says it, so it can neither skip a question nor invent an
// account. With no model reachable the chat still works: it just asks more.

const NAME_HINT = /\b(?:called|named|titled|name it|call it|project name(?: is)?)\s*:?\s+["'“]?([^"'”.,\n]{1,60})/i
const ACCOUNT_ANSWER = /^[a-z0-9_]+$/
const RETRY = /^(try again|retry)$/i

export const slugify = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

/** A name to offer: the first few words of the ask. */
export const suggestName = (brief) =>
  slugify(
    String(brief ?? '')
      .split(/\s+/)
      .slice(0, 5)
      .join(' '),
  ).slice(0, 40) || 'library-edit'

const words = (s) =>
  new Set(
    String(s ?? '')
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter(Boolean),
  )

/** What the message itself plainly says, with no model. */
export function detailsFromText(text, accounts) {
  const said = words(text)
  const account = accounts.find((a) => said.has(a.toLowerCase())) ?? null
  const projectName = slugify(NAME_HINT.exec(text)?.[1]) || null
  return { account, projectName }
}

/** Keep what the model read only if the message says it: known account, words from the text. */
export function acceptDetails(text, read, accounts) {
  const said = words(text)
  const asked = String(read?.account ?? '').toLowerCase()
  const account = accounts.find((a) => a.toLowerCase() === asked && said.has(asked)) ?? null
  const name = slugify(read?.projectName)
  const projectName = name && name.split('-').every((w) => said.has(w)) ? name : null
  return { account, projectName }
}

/** An account from an answer: a known one anywhere in it, or one new single word. */
export function accountFromAnswer(text, accounts) {
  const known = detailsFromText(text, accounts).account
  if (known) return known
  const answer = text.trim().replace(/^@/, '').toLowerCase()
  return ACCOUNT_ANSWER.test(answer) ? answer : null
}

/** Read the first message with the local model. Any failure just means more questions. */
export async function readWithModel(text, accounts, { timeoutMs = 60000 } = {}) {
  const plain = detailsFromText(text, accounts)
  if (plain.account && plain.projectName) return plain
  try {
    const { chat } = await import('../../genai-editor/backend.js')
    const reply = await chat({
      model: process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || 'qwen3.8:27b-mlx',
      temperature: 0,
      signal: AbortSignal.timeout(timeoutMs),
      schema: {
        type: 'object',
        properties: { account: { type: ['string', 'null'] }, projectName: { type: ['string', 'null'] } },
        required: ['account', 'projectName'],
      },
      messages: [
        {
          role: 'system',
          content:
            `Read a request to make a video. Reply with JSON only: {"account": ..., "projectName": ...}. ` +
            `account is one of [${accounts.join(', ')}] if the request names it, else null. ` +
            `projectName is the name the request explicitly gives the project, in its own words, else null. ` +
            `Never guess or make up either one.`,
        },
        { role: 'user', content: text },
      ],
    })
    const read = typeof reply === 'string' ? JSON.parse(reply) : reply
    const seen = acceptDetails(text, read, accounts)
    return { account: plain.account ?? seen.account, projectName: plain.projectName ?? seen.projectName }
  } catch {
    return plain
  }
}

function say(chat, text, extra = {}) {
  chat.messages.push({ role: 'agent', text, at: new Date().toISOString(), ...extra })
}

function ask(chat, field, deps, lead = '') {
  chat.asking = field
  const prefix = lead ? `${lead} ` : ''
  if (field === 'account') {
    say(chat, `${prefix}Which account is this for?`, { options: deps.accounts() })
  } else {
    say(chat, `${prefix}What should the project be called?`, { options: [suggestName(chat.brief)] })
  }
}

async function plan(chat, instruction, deps) {
  chat.lastAsk = instruction
  say(chat, 'Planning the cut from the library. This takes a minute or two.')
  await deps.save(chat)
  try {
    const result = await deps.plan(chat.project, instruction)
    // Nothing was planned: a question, or something the planner needs first.
    if (result?.answered) return say(chat, result.answer, { project: chat.project })
    const title = result?.title ?? result?.edit?.title
    say(
      chat,
      `Done. ${title ? `“${title}” is` : 'The edit is'} saved on the project. Tell me what to change for another take.`,
      {
        project: chat.project,
      },
    )
  } catch (e) {
    say(chat, `The plan failed: ${e.message}`, { options: ['Try again'], project: chat.project })
  }
}

/**
 * Take one user message, which is already on chat.messages, and move the chat
 * on. Mutates `chat`. `deps`: accounts, rememberAccount, extract, projectExists,
 * createProject, plan, save.
 */
export async function advance(chat, text, deps) {
  if (chat.project && !chat.asking) {
    const instruction = RETRY.test(text.trim()) && chat.lastAsk ? chat.lastAsk : text
    return plan(chat, instruction, deps)
  }

  const accounts = deps.accounts()
  if (chat.asking === 'account') {
    const account = accountFromAnswer(text, accounts)
    if (!account) return ask(chat, 'account', deps, 'An account is one word: letters, numbers and underscores.')
    chat.account = account
  } else if (chat.asking === 'projectName') {
    const projectName = slugify(text)
    if (!projectName) return ask(chat, 'projectName', deps, 'That leaves nothing to use as a name.')
    chat.projectName = projectName
  } else if (!chat.brief) {
    chat.brief = text
    await deps.save(chat)
    const read = await deps.extract(text, accounts)
    chat.account = read.account ?? null
    chat.projectName = read.projectName ?? null
  }
  chat.asking = null

  if (!chat.account) return ask(chat, 'account', deps)
  if (!chat.projectName) return ask(chat, 'projectName', deps)

  const name = `${chat.account}-${chat.projectName}`
  if (deps.projectExists(name)) {
    const taken = chat.projectName
    chat.projectName = null
    return ask(chat, 'projectName', deps, `There is already a project called ${taken} today.`)
  }

  say(chat, `Creating ${name}.`)
  await deps.save(chat)
  try {
    deps.rememberAccount(chat.account)
    chat.project = await deps.createProject(name)
  } catch (e) {
    say(chat, `Could not create the project: ${e.message}`, { options: ['Try again'] })
    return
  }
  return plan(chat, chat.brief, deps)
}
