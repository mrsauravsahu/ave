// Which account a clip's reels are for, decided from the footage (backlog 7.18).
//
// Footage is global: nothing says whether a ride belongs to the biking account
// or a talking head to the coding one. When the server's fixed rules (clip's
// own account, Settings pin, only account) cannot tell, the reel job asks this:
// a few frames at the clip's strongest action moments, labelled by the vision
// model, plus what was said, weighed against every account's name and
// description in one text call. "none" is an answer: a clip that fits no
// account gets no reels rather than the wrong account's.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { chat, progress } from './backend.js'
import { extractFrames } from './frames.js'
import { labelChunk } from './scenes.js'
import { accountDescription } from '../server/lib/accounts.js'

const FRAMES = 6
const SPEECH_LINES = 10

const SCHEMA = {
  type: 'object',
  properties: {
    account: { type: 'string' },
    reason: { type: 'string' },
  },
  required: ['account', 'reason'],
}

const SYSTEM = `You decide which social media account a piece of raw footage should be posted on.
You get the accounts (handle, and what each posts when it is described) and a
summary of one recording: its type, what the camera shows at its strongest
moments, and what was said.

- Match the footage to what each account posts. A described account is matched
  on its description; an undescribed one only on what its handle clearly says
  (e.g. "codewithsahu" is about code).
- If the footage clearly fits no account, answer "none".
- "reason" is one short sentence a person can check, naming what in the
  footage decided it.

Reply {"account":"<handle without @, or none>","reason":"..."}.`

const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, 'utf-8'))
  } catch {
    return null
  }
}

/** What the camera shows at the strongest moments. Never fatal. */
async function lookAt({ dir, candidates, model, signal }) {
  const top = candidates
    .filter((c) => c.kind === 'action')
    .sort((a, b) => b.score - a.score)
    .slice(0, FRAMES)
  const file = existsSync(path.join(dir, 'proxy.mp4')) ? path.join(dir, 'proxy.mp4') : path.join(dir, 'master.mp4')
  if (!top.length) return { lines: [], note: 'no action moments to look at' }
  try {
    const times = top.map((c) => Math.round(((c.start + c.end) / 2) * 10) / 10).sort((a, b) => a - b)
    const { frames, cleanup } = await extractFrames(file, { times, max: FRAMES })
    try {
      if (!frames.length) return { lines: [], note: 'no frames could be read' }
      const { scenes } = await labelChunk({
        model,
        source: path.basename(file),
        chunk: frames,
        signal,
        label: `Looking at ${frames.length} moments`,
      })
      return {
        lines: scenes.map((s) => `${s.t}s: ${s.tag}, ${s.desc}`),
        note: `${scenes.length} of ${frames.length} frames read`,
      }
    } finally {
      cleanup()
    }
  } catch (err) {
    if (signal?.aborted) throw err
    return { lines: [], note: `vision failed: ${err.message.split('\n')[0]}` }
  }
}

/**
 * Pick the account for the clip in `dir` from `accounts` (handles). Resolves
 * {account (null for none), reason, vision}. Throws when the model cannot be
 * reached or answers with a handle that is not on the list.
 */
export async function pickAccount(dir, { accounts, model, signal } = {}) {
  if (!accounts?.length) throw new Error('no accounts to choose from')
  const meta = readJson(path.join(dir, 'source.json')) ?? {}
  const type = readJson(path.join(dir, 'clip-type.json'))
  const highlights = readJson(path.join(dir, 'highlights.json'))
  const candidates = highlights?.candidates ?? []

  progress('Looking at the footage')
  const vision = await lookAt({ dir, candidates, model, signal })
  const said = candidates
    .filter((c) => c.kind === 'speech' && c.text)
    .sort((a, b) => b.score - a.score)
    .slice(0, SPEECH_LINES)
    .sort((a, b) => a.start - b.start)
    .map((c) => `${c.start.toFixed(0)}s: "${c.text}"`)

  const user = [
    'Accounts:',
    ...accounts.map((a) => `- @${a}: ${accountDescription(a).trim() || '(not described)'}`),
    '',
    `Footage: ${meta.originalName ?? path.basename(dir)}, ${Math.round(highlights?.duration ?? 0)}s, type ${type?.type ?? 'unknown'}${
      type?.reasons?.length ? ` (${type.reasons[0]})` : ''
    }.`,
    'What the camera shows at its strongest moments:',
    ...(vision.lines.length ? vision.lines : ['(not looked at)']),
    'What was said:',
    ...(said.length ? said : ['(nothing, or no speech found)']),
  ].join('\n')

  progress('Choosing the account')
  const raw = await chat({
    model,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: user },
    ],
    schema: SCHEMA,
    signal,
    label: 'Choosing the account',
  })
  const answer = String(raw?.account ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
  const reason = String(raw?.reason ?? '').trim()
  if (answer === 'none') return { account: null, reason: reason || 'fits no account', vision: vision.note }
  if (!accounts.includes(answer))
    throw new Error(
      `the model answered "${raw?.account}", which is not one of ${accounts.map((a) => `@${a}`).join(', ')}`,
    )
  return { account: answer, reason, vision: vision.note }
}
