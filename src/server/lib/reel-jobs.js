import { execFileSync, spawn } from 'child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import path from 'path'
import { listRuns } from './runner.js'
import { ACCOUNT_RE, accountDescription, accountStyle, listAccounts } from './accounts.js'
import { readAve, updateAve } from './ave-project.js'
import { renameChatsProject } from './chats-db.js'
import { anyClipBusy, listClipDirs, rotationOf, setFileRotation } from './clip-edits.js'
import { subtitlesBusy } from './clip-subtitles.js'
import { readGenaiJob, runningGenaiJobIds, startGenaiJob, stopGenaiJob } from './genai-jobs.js'
import { sourceDirFor } from './ingest.js'
import { logger, since } from './log.js'
import { PROJECTS_DIR, killStage, listRenders, projectPath, runningProjects } from './pipeline.js'
import { renderQualityOf } from './render-quality.js'
import {
  applyReelStyle,
  clipAccountRule,
  fallbackAccount,
  reelAspectFor,
  reelCount,
  reelLength,
  resolveReelStyle,
} from './reels.js'
import { getSettings } from './settings.js'
import { buildSrt, transcriptToSrtEntries } from './srt.js'

// Ready-to-post reels from one long clip (backlog 7.11, 7.12). A job is:
//
//   index    clip type + moment index (the `index` stage), if ingest did not
//   transcribe the large-model transcript, if ingest did not write it
//   project  `<date>-<account>-reels-<clip>`, 9:16, the reel request
//   plan     the genai CLI's --reels mode, as an ordinary genai job
//   excerpts each cut re-pointed at a short stream copy of the master
//
// That is all a run does: the reels are saved edits, ready to open. Rendering
// is the slow part, so it waits for the owner: the panel's Render (or Render
// all) queues a render job, the same `rerender` mode as a restyle, through the
// editor's own render route.
//
// Jobs start two ways: automatically, when a scan finds a freshly ingested and
// indexed clip with no reel record (`trigger: auto`), or from the clip's page
// (`manual`, works with the automatic switch off). Either way they go through
// one background queue: one job at a time, waiting while the owner's own work
// runs (a render, an ingest stage, a GenAI run, a transcription, a quick
// action), paused from Settings across restarts, every child process niced.
//
// Each clip's jobs are journalled in its dir (reels.json). A finished job
// replaces the reels of the job before it for the same clip and account, so a
// regenerate never piles up duplicates; a cancelled or failed one removes what
// it made and leaves the previous reels alone.

const log = logger('reels')

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const CLI = path.join(REPO_ROOT, 'src', 'genai-editor', 'bin', 'genai-editor')
const AVE_STAGE = path.join(REPO_ROOT, 'src', 'server', 'pipeline', 'bin', 'ave-stage')
const KEEP = 10
const POLL_MS = 2000
const TICK_MS = 3000
const SCAN_MS = 10000
const NICE = ['nice', '-n', '15']

const queue = [] // { clip, id } in order
let active = null // the job running now
let started = false

const journal = (dir) => path.join(dir, 'reels.json')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const isDone = (j) => ['completed', 'failed', 'cancelled', 'skipped'].includes(j.status)

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, 'utf-8'))
  } catch {
    return null
  }
}

function readJournal(dir) {
  return readJson(journal(dir)) ?? []
}

function persist(dir, job) {
  const { _child, _cancel, _before, ...plain } = job
  const jobs = [plain, ...readJournal(dir).filter((j) => j.id !== job.id)].slice(0, KEEP)
  writeFileSync(`${journal(dir)}.tmp`, JSON.stringify(jobs, null, 2) + '\n', 'utf-8')
  renameSync(`${journal(dir)}.tmp`, journal(dir))
}

/** In-memory jobs (queued or running) win over the journal, which lags a poll. */
const live = new Map() // job id -> job

/** A clip's reel jobs, newest first. */
export function listReelJobs(clipId) {
  const dir = sourceDirFor(clipId)
  if (!dir) return null
  return readJournal(dir).map((j) => {
    const l = live.get(j.id)
    return l ? publicJob(l) : j
  })
}

const publicJob = ({ _child, _cancel, _before, ...j }) => ({
  ...j,
  position: j.status === 'queued' ? queue.findIndex((q) => q.id === j.id) + 1 : null,
})

/** The background queue as the UI shows it. */
export function reelQueue() {
  return {
    paused: getSettings().reelsPaused === true,
    active: active ? publicJob(active) : null,
    queued: queue
      .map((q) => live.get(q.id))
      .filter(Boolean)
      .map(publicJob),
  }
}

// --- whose clip is it -------------------------------------------------------

/**
 * The account a clip's reels are for, as far as fixed rules tell
 * (`clipAccountRule`): the clip's own `account` in source.json, else the one
 * pinned in Settings, else the only account. Otherwise `{pick: [...]}`: the
 * job's account step has the genai service choose from the footage.
 */
export function accountForClip(dir) {
  const meta = readJson(path.join(dir, 'source.json')) ?? {}
  return clipAccountRule({
    sourceAccount: typeof meta.account === 'string' && ACCOUNT_RE.test(meta.account) ? meta.account : null,
    pinned: getSettings().reelsAccount || null,
    accounts: listAccounts(),
  })
}

/** Whether an account gets reels without being asked (its switch, else its description). */
function autoAllowed(s, account) {
  const override = s.autoReelsAccounts?.[account]
  return override === true || (override !== false && Boolean(accountDescription(account).trim()))
}

/**
 * Whether a clip gets reels without being asked, and why not. With `pick` the
 * account is not known yet: on when any account it may go to would get them;
 * the account step checks the one picked.
 */
export function autoReelsFor(account, { pick = null } = {}) {
  const s = getSettings()
  if (!s.autoReels) return { on: false, reason: 'automatic reels are off in Settings' }
  if (pick) {
    if (pick.some((a) => autoAllowed(s, a))) return { on: true }
    return { on: false, reason: 'no account has a description; describing one turns on ready reels' }
  }
  if (!account) return { on: false, reason: 'no account for this clip (choose one under Settings > Reels)' }
  const override = s.autoReelsAccounts?.[account]
  if (override === false) return { on: false, reason: `automatic reels are off for @${account}` }
  if (override === true) return { on: true }
  if (!accountDescription(account).trim())
    return { on: false, reason: `@${account} has no description; describing it turns on ready reels` }
  return { on: true }
}

// --- the queue --------------------------------------------------------------

/** Why background work has to wait right now, or null. User work goes first. */
function busyReason(job) {
  if (getSettings().reelsPaused) return 'paused'
  const own = job?.project ?? null
  const renders = runningProjects().filter((p) => p !== own)
  if (renders.length) return `a render or stage is running (${renders[0]})`
  // Imported lazily: routes/editor.js is a route module, loaded by index.js.
  const preparing = editorPreparing().filter((p) => p !== own)
  if (preparing.length) return `a render is being prepared (${preparing[0]})`
  const stage = listRuns().find((r) => r.state === 'running')
  if (stage) return `an ingest stage is running (${stage.stage} ${stage.arg})`
  const genai = runningGenaiJobIds().filter((id) => id !== job?.genaiJob)
  if (genai.length) return 'a GenAI run is going'
  if (subtitlesBusy()) return 'a clip is being transcribed'
  if (anyClipBusy()) return 'a quick action is running'
  return null
}

let editorPreparing = () => []
import('../routes/editor.js')
  .then((m) => {
    editorPreparing = m.rendersPreparing
  })
  .catch(() => {})

/**
 * Wait until background work may run. Logs a deferral once per reason, and
 * records it on the job so the UI can say why it is waiting.
 */
async function waitTurn(job, dir) {
  let last = null
  const t0 = performance.now()
  for (;;) {
    if (job._cancel) throw new CancelledError()
    const reason = busyReason(job)
    if (!reason) break
    if (reason !== last) {
      job.deferred = { reason, since: new Date().toISOString() }
      persist(dir, job)
      log.info({ clip: job.clip, job: job.id, reason }, `${job.clip}: reels deferred, ${reason}`)
      last = reason
    }
    await wait(TICK_MS)
  }
  if (last) {
    log.info({ clip: job.clip, job: job.id, ms: since(t0) }, `${job.clip}: reels resumed after waiting ${since(t0)}ms`)
    job.deferred = null
    persist(dir, job)
  }
}

/** The account step decided this clip gets no reels: the job ends as skipped. */
class SkipError extends Error {}

class CancelledError extends Error {
  constructor() {
    super('Cancelled.')
  }
}

const STYLE_KEYS = [
  'font',
  'titleFont',
  'subtitleFont',
  'titleSize',
  'subtitleSize',
  'titleShadow',
  'subtitleShadow',
  'titleOutline',
  'subtitleOutline',
  'titleBox',
  'subtitleBox',
]
function runStyle(raw) {
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(STYLE_KEYS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]]))
}

/** The clip's newest finished run with reels in it (a re-render carries them all). */
const latestDone = (dir) => readJournal(dir).find((j) => j.status === 'completed' && j.project && j.edits?.length)

/** Put a job on the queue. Throws with `status` for the route. */
export function enqueueReels(
  clipKey,
  { account, pick, count, length, seconds, quality, style, moments, trigger = 'manual' } = {},
) {
  const dir = sourceDirFor(clipKey)
  if (!dir || !existsSync(path.join(dir, 'master.mp4')))
    throw Object.assign(new Error('Clip not found'), { status: 404 })
  if (!existsSync(path.join(dir, 'proxy.mp4')))
    throw Object.assign(new Error('This clip has not been ingested yet (no proxy or audio to index)'), { status: 409 })
  const clip = path.basename(dir)
  if (active?.clip === clip || queue.some((q) => q.clip === clip))
    throw Object.assign(new Error('Reels are already queued or being made for this clip'), { status: 409 })
  // No account given: the fixed rules, else the genai service picks one from
  // the footage in the job's account step (pickFrom).
  // Moments the owner ticked: one reel made from exactly those, no model, added
  // to the reels the clip already has instead of replacing them.
  let picked = null
  if (moments !== undefined) {
    const known = new Set((readJson(path.join(dir, 'highlights.json'))?.candidates ?? []).map((c) => c.id))
    picked = [...new Set(Array.isArray(moments) ? moments.map(String) : [])]
    if (!picked.length) throw Object.assign(new Error('Pick at least one moment'), { status: 400 })
    const unknown = picked.filter((id) => !known.has(id))
    if (unknown.length)
      throw Object.assign(new Error(`Not moments of this clip: ${unknown.join(', ')}`), { status: 400 })
  }
  let acct = String(account ?? '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
  // A picked reel joins the reels already made, so it is for their account.
  if (picked && !acct) acct = latestDone(dir)?.account ?? ''
  let pickFrom = null
  if (!acct) {
    const choice = pick?.length ? { pick } : accountForClip(dir)
    if (choice.pick) pickFrom = choice.pick
    else acct = choice.account ?? ''
  }
  if (!pickFrom && !ACCOUNT_RE.test(acct))
    throw Object.assign(new Error('Choose the account the reels are for'), { status: 400 })

  const s = getSettings()
  const job = {
    id: `reel-${Date.now()}`,
    clip,
    account: acct || null,
    pickFrom,
    accountPick: null,
    described: acct ? Boolean(accountDescription(acct).trim()) : null,
    count: picked ? 1 : reelCount(count ?? s.reelCount),
    picked,
    // Short / medium are ranges a spoken thought may run into; precise is exact.
    ...(({ mode, min, target, max }) => ({ length: mode, minSeconds: min, seconds: target, maxSeconds: max }))(
      reelLength({ length: length ?? s.reelLength, seconds: seconds ?? s.reelSeconds }),
    ),
    quality: renderQualityOf(quality),
    // This run's text style over the account's (font, sizes, shadows); resolved
    // once the account is known.
    style: runStyle(style),
    trigger,
    status: 'queued',
    deferred: null,
    step: null,
    steps: [],
    project: null,
    edits: [],
    error: null,
    queuedAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  }
  live.set(job.id, job)
  queue.push({ clip, id: job.id })
  persist(dir, job)
  log.info(
    { clip, job: job.id, trigger, account: acct, count: job.count, seconds: job.seconds, position: queue.length },
    `${clip}: reels queued (${trigger}, ${job.count} x ${job.length === 'precise' ? `${job.seconds}s` : `${job.length} ${job.minSeconds}-${job.maxSeconds}s`} ${
      pickFrom
        ? `for the account GenAI picks of ${pickFrom.map((a) => `@${a}`).join(', ')}`
        : `for @${acct}${job.described ? '' : ', no description'}`
    }), position ${queue.length}`,
  )
  setImmediate(pump)
  return publicJob(job)
}

/**
 * Re-render the clip's finished reels in a new look without picking or cutting
 * again: the same edits, their title and subtitles restyled (this run's style
 * over the account's), rendered again. Minutes instead of a full run, and the
 * cuts the owner already approved stay as they are. Throws with `status`.
 */
export function rerenderReels(clipKey, { style, quality, edits: only, restyle = true } = {}) {
  const dir = sourceDirFor(clipKey)
  if (!dir) throw Object.assign(new Error('Clip not found'), { status: 404 })
  const clip = path.basename(dir)
  if (active?.clip === clip || queue.some((q) => q.clip === clip))
    throw Object.assign(new Error('Reels are already queued or being made for this clip'), { status: 409 })
  const prev = readJournal(dir).find((j) => j.status === 'completed' && j.project && j.edits?.length)
  if (!prev) throw Object.assign(new Error('This clip has no finished reels to re-render'), { status: 409 })
  const ave = readAve(prev.project)
  const edits = prev.edits.filter((e) => (ave.edits ?? []).some((x) => x.id === e.id))
  if (!edits.length)
    throw Object.assign(new Error("The finished reels' edits are gone; make new reels instead"), { status: 409 })
  // Just some of them (one reel's Re-render): the job still carries every reel,
  // so the panel keeps showing them all, but only these are restyled and
  // rendered; the rest keep their renders as they are.
  const targets =
    Array.isArray(only) && only.length
      ? edits.filter((e) => only.includes(e.id)).map((e) => e.id)
      : edits.map((e) => e.id)
  if (!targets.length)
    throw Object.assign(new Error("That reel is not among this clip's finished reels"), { status: 404 })
  const job = {
    ...Object.fromEntries(
      [
        'account',
        'described',
        'accountPick',
        'count',
        'length',
        'minSeconds',
        'seconds',
        'maxSeconds',
        'planner',
        'plannerReason',
        'vision',
        'clipType',
      ].map((k) => [k, prev[k]]),
    ),
    id: `reel-${Date.now()}`,
    clip,
    mode: 'rerender',
    // false: render the reels as they are (a first render, or after editing
    // one in the editor), without applying the text style over it.
    restyle: restyle !== false,
    from: prev.id,
    quality: renderQualityOf(quality ?? prev.quality),
    style: { ...(prev.style ?? {}), ...runStyle(style) },
    trigger: 'manual',
    status: 'queued',
    deferred: null,
    step: null,
    steps: [],
    project: prev.project,
    projectExisted: true,
    targets,
    edits: edits.map((e) => {
      if (!targets.includes(e.id)) return e
      const { renderId, renderStatus, renderMs, output, ...rest } = e
      return rest
    }),
    error: null,
    queuedAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
  }
  live.set(job.id, job)
  queue.push({ clip, id: job.id })
  persist(dir, job)
  log.info(
    { clip, job: job.id, from: prev.id, edits: job.edits.length },
    `${clip}: reels re-render queued (${targets.length} of ${job.edits.length} reel(s), same cuts), position ${queue.length}`,
  )
  setImmediate(pump)
  return publicJob(job)
}

/**
 * The reels' excerpts turned the way the clip is now. Excerpts are stream copies
 * of the master cut when the reel was made (or reused from an earlier run), so
 * turning the clip afterwards left them, and the bakes made from them, the old
 * way round. Rewriting an excerpt makes it newer than its bakes, so the render
 * bakes it again. `ids` limits it to some edits.
 */
function syncRotation(job, dir, ids = null) {
  const master = path.join(dir, 'master.mp4')
  if (!existsSync(master)) return null
  const want = rotationOf(master)
  const pub = path.join(projectPath(job.project), 'public')
  const files = new Set()
  for (const e of readAve(job.project).edits ?? []) {
    if (ids && !ids.has(e.id)) continue
    if (e.state?.reel?.clip && e.state.reel.clip !== job.clip) continue
    for (const c of e.state?.clips ?? []) if (c.source?.startsWith(`${job.clip.slice(-8)}-`)) files.add(c.source)
  }
  let turned = 0
  for (const f of files) {
    const p = path.join(pub, f)
    if (existsSync(p) && rotationOf(p) !== want) {
      setFileRotation(p, want)
      turned++
    }
  }
  if (turned)
    log.info(
      { clip: job.clip, job: job.id, turned, rotation: want },
      `${job.clip}: turned ${turned} excerpt(s) to ${want}° to match the clip`,
    )
  return turned ? `${turned} excerpt(s) turned to ${want}° like the clip` : null
}

/** The finished reels' title and subtitles in the resolved style; the old states kept to undo. */
function restyleStep(job, dir) {
  const style = resolveReelStyle(accountStyle(job.account), job.style ?? {})
  const ids = new Set(job.targets ?? job.edits.map((e) => e.id))
  job._before = {}
  updateAve(job.project, (ave) => {
    for (const e of ave.edits ?? []) {
      if (!ids.has(e.id)) continue
      job._before[e.id] = e.state
      e.state = applyReelStyle(e.state, style)
    }
    return ave
  })
  const turned = syncRotation(job, dir, ids)
  return `${turned ? `${turned}; ` : ''}${Object.keys(job._before).length} reel(s): title ${style.titleFont ?? 'default font'} ${style.titleSize}px${style.titleShadow ? ' + shadow' : ''}, subtitles ${style.subtitleFont ?? 'default font'} ${style.subtitleSize}px${style.subtitleShadow ? ' + shadow' : ''}`
}

/** After a re-render: the reels' earlier renders go, the new ones stay. */
function dropOlderRenders(job) {
  const ids = new Set(job.targets ?? job.edits.map((e) => e.id))
  const keep = new Set(job.edits.map((e) => e.renderId).filter(Boolean))
  let gone = []
  updateAve(job.project, (ave) => {
    gone = (ave.renders ?? []).filter((r) => ids.has(r.editId) && !keep.has(String(r.id)))
    ave.renders = (ave.renders ?? []).filter((r) => !(ids.has(r.editId) && !keep.has(String(r.id))))
    return ave
  })
  const projDir = projectPath(job.project)
  for (const r of gone) {
    rmSync(path.join(projDir, 'out', `render-${r.id}.mp4`), { force: true })
    rmSync(path.join(projDir, 'logs', `render-${r.id}.txt`), { force: true })
  }
  return gone.length
}

/** Record that a clip gets no reels: the owner said skip, or the auto rules did. */
export function skipReels(clipKey, { reason, trigger = 'user' } = {}) {
  const dir = sourceDirFor(clipKey)
  if (!dir) throw Object.assign(new Error('Clip not found'), { status: 404 })
  const clip = path.basename(dir)
  const queued = queue.find((q) => q.clip === clip)
  if (queued) cancelReels(clip, queued.id)
  const job = {
    id: `reel-${Date.now()}`,
    clip,
    trigger,
    status: 'skipped',
    reason: reason ?? 'skipped by the owner',
    steps: [],
    edits: [],
    queuedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  }
  persist(dir, job)
  log.info({ clip, job: job.id, trigger, reason: job.reason }, `${clip}: reels skipped (${job.reason})`)
  return job
}

/** Cancel a queued or running job: kill its children, remove what it made. */
export function cancelReels(clipKey, id) {
  const job = live.get(id)
  if (!job || job.clip !== path.basename(sourceDirFor(clipKey) ?? '')) return null
  const dir = sourceDirFor(job.clip)
  const qi = queue.findIndex((q) => q.id === id)
  if (qi >= 0) {
    queue.splice(qi, 1)
    finish(job, dir, 'cancelled', 'Cancelled before it started.')
    return publicJob(job)
  }
  job._cancel = true
  try {
    job._child?.kill('SIGTERM')
  } catch {}
  if (job.genaiJob && job.project) stopGenaiJob(projectPath(job.project), job.genaiJob)
  if (job.project && job.step === 'render') killStage(job.project)
  log.info({ clip: job.clip, job: id, step: job.step }, `${job.clip}: reels cancel asked during ${job.step}`)
  return publicJob(job)
}

function finish(job, dir, status, error = null) {
  job.status = status
  job.error = error
  job.step = null
  job.deferred = null
  job.finishedAt = new Date().toISOString()
  job.ms = job.startedAt ? Date.now() - Date.parse(job.startedAt) : 0
  live.delete(job.id)
  persist(dir, job)
  const line = `${job.clip}: reels ${status}${job.startedAt ? ` in ${job.ms}ms` : ''}${error ? `: ${error}` : ''}`
  if (status === 'completed') log.info({ clip: job.clip, job: job.id, ms: job.ms, project: job.project }, line)
  else if (status === 'skipped')
    log.info({ clip: job.clip, job: job.id, ms: job.ms, reason: job.reason }, `${line}: ${job.reason}`)
  else if (status === 'cancelled') log.warn({ clip: job.clip, job: job.id, ms: job.ms }, line)
  else log.error({ clip: job.clip, job: job.id, ms: job.ms, err: error }, line)
}

async function pump() {
  if (active || !queue.length) return
  const next = queue[0]
  const job = live.get(next.id)
  if (!job) {
    queue.shift()
    return pump()
  }
  // Checked before it leaves the queue, so a deferred job still shows as queued.
  const reason = busyReason(job)
  if (reason) {
    if (job.deferred?.reason !== reason) {
      job.deferred = { reason, since: new Date().toISOString() }
      persist(sourceDirFor(job.clip), job)
      log.info({ clip: job.clip, job: job.id, reason }, `${job.clip}: reels deferred, ${reason}`)
    }
    return
  }
  queue.shift()
  active = job
  try {
    await runJob(job)
  } finally {
    active = null
    setImmediate(pump)
  }
}

// --- the steps --------------------------------------------------------------

/** Run one step after waiting its turn; timed, logged, recorded on the job. */
async function step(job, dir, name, fn) {
  await waitTurn(job, dir)
  const t0 = performance.now()
  job.step = name
  persist(dir, job)
  log.info({ clip: job.clip, job: job.id, step: name }, `${job.clip}: reels ${name} started`)
  try {
    const note = await fn()
    if (job._cancel) throw new CancelledError()
    const ms = since(t0)
    job.steps.push({ step: name, ms, note: note ?? null })
    persist(dir, job)
    log.info(
      { clip: job.clip, job: job.id, step: name, ms },
      `${job.clip}: reels ${name} done in ${ms}ms${note ? ` (${note})` : ''}`,
    )
  } catch (err) {
    const e = job._cancel ? new CancelledError() : err
    if (e instanceof SkipError) {
      // A decision, not a failure: the job ends as skipped with this reason.
      job.steps.push({ step: name, ms: since(t0), note: e.message })
      log.info(
        { clip: job.clip, job: job.id, step: name, ms: since(t0) },
        `${job.clip}: reels ${name} decided to skip after ${since(t0)}ms`,
      )
      throw e
    }
    job.steps.push({ step: name, ms: since(t0), error: e.message })
    if (!(e instanceof CancelledError))
      log.error(
        { clip: job.clip, job: job.id, step: name, ms: since(t0), err: e.message },
        `${job.clip}: reels ${name} failed after ${since(t0)}ms: ${e.message}`,
      )
    throw e
  }
}

/** A niced child, kept on the job so Cancel can kill it. Resolves its output. */
function runChild(job, cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(NICE[0], [...NICE.slice(1), cmd, ...args], { env: process.env, ...opts })
    job._child = child
    let out = ''
    let err = ''
    child.stdout?.on('data', (d) => (out += d))
    child.stderr?.on('data', (d) => (err = (err + d).slice(-4000)))
    child.on('error', reject)
    child.on('close', (code) => {
      job._child = null
      if (code === 0) resolve(out)
      else reject(new Error(`${path.basename(cmd)} exited ${code}: ${err.trim().split('\n').slice(-3).join(' / ')}`))
    })
  })
}

/**
 * No account was given or fixed by rule: the genai service looks at the footage
 * and picks one of `pickFrom` (or none). Without the model, the only described
 * one. An automatic job then follows the picked account's switches.
 */
async function accountStep(job, dir) {
  const from = job.pickFrom ?? []
  let pick
  try {
    const out = await runChild(job, process.execPath, [CLI, '--pick-account', dir, '--accounts', from.join(',')], {
      cwd: path.dirname(CLI),
    })
    const r = JSON.parse(out)
    pick = { account: r.account ?? null, reason: r.reason ?? '', picker: 'model', vision: r.vision ?? null, from }
  } catch (err) {
    if (job._cancel) throw new CancelledError()
    const why = err.message.split('\n')[0]
    const fb = fallbackAccount(from, listAccounts())
    if (!fb)
      throw new Error(
        `could not tell which account this clip is for (model not used: ${why}); choose one when making reels, or pin one under Settings > Ready reels`,
      )
    pick = {
      account: fb,
      reason: `model not used (${why}); @${fb} is the only described account`,
      picker: 'fallback',
      vision: null,
      from,
    }
  }
  job.accountPick = pick
  persist(dir, job)
  if (!pick.account)
    throw new SkipError(`GenAI found it fits none of ${from.map((a) => `@${a}`).join(', ')}: ${pick.reason}`)
  if (job.trigger === 'auto') {
    const auto = autoReelsFor(pick.account)
    if (!auto.on) throw new SkipError(`GenAI says this is for @${pick.account} (${pick.reason}), but ${auto.reason}`)
  }
  job.account = pick.account
  job.described = Boolean(accountDescription(pick.account).trim())
  persist(dir, job)
  return `@${pick.account} by ${pick.picker}: ${pick.reason}${pick.vision ? ` (vision: ${pick.vision})` : ''}`
}

async function indexStep(job, dir) {
  // Schema 2 indexes whole thoughts; an older index (speech cut every 10 s and
  // at every pause) is rebuilt by the stage.
  const schema = readJson(path.join(dir, 'highlights.json'))?.schema ?? 0
  if (existsSync(path.join(dir, 'clip-type.json')) && schema >= 2) return 'already indexed'
  await runChild(job, AVE_STAGE, ['index', job.clip])
  return 'index stage (niced)'
}

/**
 * The large-model transcript the storyboard reads and the captions use. The
 * fast pass mishears a rider over wind; ingest writes this one when a GPU is
 * there, so this is for clips ingested before that (or on a CPU-only box).
 */
async function transcribeStep(job, dir) {
  if (existsSync(path.join(dir, 'transcript.large.json'))) return 'already transcribed (large)'
  if (readJson(path.join(dir, 'clip-type.json'))?.transcribe === 'none') return 'no speech to transcribe'
  await runChild(job, AVE_STAGE, ['transcribe', job.clip])
  return 'transcribe stage, large model (niced)'
}

/**
 * One project per clip and account, found again on the next run. A finished
 * job renames its project after its reels (nameReelProject), so the project is
 * found through the clip's journal first; the `-reels-<clip>` suffix is the
 * name it is made with and how projects from before the rename are found.
 */
function reelProjectName(account, clipId, dir) {
  const known = readJournal(dir).find((j) => j.account === account && j.project && existsSync(projectPath(j.project)))
  if (known) return known.project
  const tail = `-${account}-reels-${clipId.slice(-8)}`
  const found = existsSync(PROJECTS_DIR)
    ? readdirSync(PROJECTS_DIR).find((d) => /^\d{4}-\d{2}-\d{2}-/.test(d) && d.endsWith(tail))
    : null
  return found ?? `${new Date().toISOString().slice(0, 10)}${tail}`
}

/** Lowercase words joined by dashes, as a project name segment. */
const slug = (text) =>
  String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/**
 * The name a reel project should have: `<date>-<account>-<reel titles>`, e.g.
 * `2026-12-02-explorewithsahu-tractor-trouble-chain-check`, so the Projects list
 * reads what the reels are about instead of `reels 0dbf97ec`. The date is the
 * one the project was made on. Null when its reels have no titles yet.
 */
export function reelProjectTitleName(project, account, titles) {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(project)?.[0] ?? new Date().toISOString().slice(0, 10)
  let tail = ''
  for (const t of [...new Set(titles.map(slug).filter(Boolean))]) {
    const next = tail ? `${tail}-${t}` : t
    // Long enough to tell projects apart, short enough to read in a list.
    if (tail && next.length > 60) break
    tail = next.slice(0, 80).replace(/-+$/, '')
  }
  return tail ? `${date}-${account}-${tail}` : null
}

/**
 * Rename a clip's reel project after its reels and point everything that names
 * it (the clip's journal, chats) at the new folder. Skipped while anything runs
 * for the project. Returns the name it has now.
 */
function nameReelProject(dir, project, account, clip) {
  if (!project || !existsSync(projectPath(project)) || runningProjects().includes(project)) return project
  const titles = (readAve(project).edits ?? [])
    .filter((e) => !e.state?.reel?.clip || e.state.reel.clip === clip)
    .map((e) => e.name ?? e.state?.name)
    .filter(Boolean)
  const want = reelProjectTitleName(project, account, titles)
  if (!want || want === project) return project
  let name = want
  for (let n = 2; existsSync(projectPath(name)); n++) name = `${want}-${n}`
  renameSync(projectPath(project), projectPath(name))
  const jobs = readJournal(dir).map((j) => (j.project === project ? { ...j, project: name } : j))
  writeFileSync(`${journal(dir)}.tmp`, JSON.stringify(jobs, null, 2) + '\n', 'utf-8')
  renameSync(`${journal(dir)}.tmp`, journal(dir))
  for (const j of live.values()) if (j.project === project) j.project = name
  // Not awaited: the rename has happened on disk either way, and a chat left
  // pointing at the old name is worth a warning, not a failed reel.
  renameChatsProject(project, name).catch((err) =>
    log.warn({ err: err.message }, `chats not moved to ${name}: ${err.message}`),
  )
  log.info({ clip, from: project, to: name }, `${clip}: reel project renamed ${project} -> ${name}`)
  return name
}

/** The reel frame for the clip's master: its picture contained in 9:16 (see reelAspectFor). */
function reelAspectOf(dir) {
  const master = path.join(dir, 'master.mp4')
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', master],
      { encoding: 'utf-8' },
    )
    // The first "WxH" line: ffprobe can print more than one for a stream.
    const [w, h] = (out.split(/\s+/).find((l) => /^\d+x\d+$/.test(l)) ?? '').split('x').map(Number)
    return reelAspectFor(w, h, rotationOf(master))
  } catch {
    return reelAspectFor(0, 0)
  }
}

function projectStep(job, dir) {
  const meta = readJson(path.join(dir, 'source.json')) ?? {}
  const type = readJson(path.join(dir, 'clip-type.json'))
  const highlights = readJson(path.join(dir, 'highlights.json'))
  if (!highlights?.candidates?.length) throw new Error('the moment index is empty')

  const name = reelProjectName(job.account, job.clip, dir)
  const projDir = projectPath(name)
  job.projectExisted = existsSync(projDir)
  mkdirSync(path.join(projDir, 'public'), { recursive: true })
  // The whole master is deliberately not put in the project: the render bakes
  // every source it frames from start to end, and a 9:16 bake of a 40 minute
  // 4K ride is tens of GB. The reels play excerpts instead (excerptStep).
  const transcript =
    readJson(path.join(dir, 'transcript.large.json')) ?? readJson(path.join(dir, 'transcript.base.json'))
  // The whole clip's subtitles go to the planner, which storyboards from them
  // and decides where each spoken cut starts and ends.
  const subtitles = transcript ? transcriptToSrtEntries(transcript) : []
  const cues = subtitles.length
  updateAve(name, (ave) => {
    // The whole picture in a vertical file, not a crop of it.
    ave.settings = { ...(ave.settings ?? {}), aspectRatio: reelAspectOf(dir), renderer: 'melt', origin: 'ai' }
    return ave
  })
  mkdirSync(path.join(projDir, '.ave'), { recursive: true })
  writeFileSync(
    path.join(projDir, '.ave', 'reel-request.json'),
    JSON.stringify({
      job: job.id,
      clip: job.clip,
      source: `${job.clip}.mp4`,
      originalName: meta.originalName ?? null,
      proxy: existsSync(path.join(dir, 'proxy.mp4')) ? path.join(dir, 'proxy.mp4') : path.join(dir, 'master.mp4'),
      type: type?.type ?? highlights.type ?? 'mixed',
      duration: highlights.duration,
      count: job.count,
      picked: job.picked ?? null,
      length: job.length ?? 'precise',
      style: resolveReelStyle(accountStyle(job.account), job.style ?? {}),
      seconds: job.seconds,
      minSeconds: job.minSeconds ?? job.seconds,
      maxSeconds: job.maxSeconds ?? job.seconds,
      candidates: highlights.candidates,
      motion: highlights.motion,
      subtitles: subtitles.map((e) => ({ start: e.start, end: e.end, text: e.text })),
    }) + '\n',
    'utf-8',
  )
  job.project = name
  job.clipType = type ? { type: type.type, transcribe: type.transcribe, reasons: type.reasons } : null
  return `${name}, ${cues} caption cues, ${highlights.candidates.length} candidates`
}

async function planStep(job) {
  const projDir = projectPath(job.project)
  // A picked reel is added to the reels already there: they come along.
  if (job.picked) {
    const prev = latestDone(sourceDirFor(job.clip))
    job.carried = prev && prev.project === job.project ? prev.edits : []
  }
  const g = startGenaiJob(projDir, {
    cli: CLI,
    args: [job.project, '--reels'],
    env: { ...process.env, AVE_WRITE: 'file' },
    instruction: job.picked
      ? `reel from ${job.picked.length} picked moment(s)`
      : `reels: ${job.count} x ${job.length === 'precise' || !job.length ? `${job.seconds}s` : `${job.length} (${job.minSeconds}-${job.maxSeconds}s)`}`,
    vision: true,
    background: true,
  })
  job.genaiJob = g.id
  let state = g
  while (state.status === 'running') {
    await wait(POLL_MS)
    state = readGenaiJob(projDir, g.id) ?? { status: 'failed', error: 'the planning job vanished' }
  }
  if (job._cancel) throw new CancelledError()
  if (state.status !== 'completed') throw new Error(state.error ?? 'planning failed')
  const r = state.result
  job.planner = r.planner
  job.plannerReason = r.reason ?? null
  job.vision = r.vision ?? null
  // `ranges` are the cuts in the clip's own time (before the excerpts re-point
  // them), so the moments list can show which moments a reel plays.
  job.edits = r.edits.map(({ state: s, ...e }) => ({
    ...e,
    moments: s?.reel?.moments ?? [],
    ranges: (s?.clips ?? []).map((c) => [c.inTime, c.outTime]),
  }))
  return `${r.edits.length} edit(s), planner ${r.planner}${r.reason ? ` (${r.reason})` : ''}, vision: ${r.vision}, picks: ${job.edits.map((e) => `"${e.name}" [${e.moments.join(' ')}]`).join('; ')}`
}

// Seconds of footage kept either side of a cut in its excerpt, so the reel can
// still be trimmed a little in the editor.
const HANDLE = 2

/** The last keyframe at or before `t`, so a stream copy starts exactly there. */
async function keyframeAtOrBefore(job, file, t) {
  try {
    const from = Math.max(0, t - 4)
    const out = await runChild(job, 'ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-skip_frame',
      'nokey',
      '-show_entries',
      'frame=pts_time',
      '-read_intervals',
      `${from}%${t + 0.05}`,
      '-of',
      'csv=p=0',
      file,
    ])
    const keys = out
      .split(/[\s,]+/)
      .map(Number)
      .filter((k) => Number.isFinite(k) && k <= t + 0.001)
    return keys.length ? Math.max(...keys) : Math.floor(t)
  } catch (err) {
    if (job._cancel) throw err
    return Math.floor(t)
  }
}

/** Merge [start, end] ranges that touch. */
function mergeRanges(ranges) {
  const out = []
  for (const r of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (out.length && r[0] <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], r[1])
    else out.push([...r])
  }
  return out
}

/**
 * Each reel's cuts re-pointed at short stream-copied excerpts of the master
 * (keyframe-aligned, the cut plus HANDLE seconds each side, no re-encode), each
 * with its own slice of the transcript as captions. The render then frames
 * seconds of footage, not the whole ride.
 */
async function excerptStep(job, dir) {
  const master = path.join(dir, 'master.mp4')
  const pub = path.join(projectPath(job.project), 'public')
  const whole = `${job.clip}.mp4`
  const duration = readJson(path.join(dir, 'highlights.json'))?.duration ?? Infinity
  const transcript =
    readJson(path.join(dir, 'transcript.large.json')) ?? readJson(path.join(dir, 'transcript.base.json'))
  const entries = transcript ? transcriptToSrtEntries(transcript) : []
  const ave = readAve(job.project)

  const plans = []
  const files = new Map()
  for (const e of job.edits) {
    const entry = (ave.edits ?? []).find((x) => x.id === e.id)
    if (!entry) continue
    const clips = entry.state.clips.filter((c) => c.source === whole)
    const windows = []
    for (const [a, b] of mergeRanges(
      clips.map((c) => [Math.max(0, c.inTime - HANDLE), Math.min(duration, c.outTime + HANDLE)]),
    )) {
      const start = await keyframeAtOrBefore(job, master, a)
      const w = { start, end: b, name: `${job.clip.slice(-8)}-${Math.round(start * 10)}-${Math.round(b * 10)}.mp4` }
      windows.push(w)
      files.set(w.name, w)
    }
    plans.push({ id: e.id, windows })
  }

  let bytes = 0
  job.excerpts = []
  for (const w of files.values()) {
    const out = path.join(pub, w.name)
    if (!existsSync(out)) {
      // Recorded before it is written, so a cancel mid-copy removes it.
      job.excerpts.push(w.name)
      await runChild(job, 'ffmpeg', [
        '-v',
        'error',
        '-y',
        '-ss',
        String(w.start),
        '-i',
        master,
        '-t',
        String(w.end - w.start),
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        '-c',
        'copy',
        '-avoid_negative_ts',
        'make_zero',
        '-movflags',
        '+faststart',
        out,
      ])
      const cues = entries
        .filter((x) => x.end > w.start && x.start < w.end)
        .map((x) => ({ ...x, start: Math.max(0, x.start - w.start), end: Math.min(w.end, x.end) - w.start }))
      if (cues.length)
        writeFileSync(path.join(pub, `${w.name.replace(/\.mp4$/, '')}.subtitle.srt`), buildSrt(cues), 'utf-8')
    }
    bytes += statSync(out).size
  }

  updateAve(job.project, (next) => {
    for (const p of plans) {
      const entry = (next.edits ?? []).find((x) => x.id === p.id)
      for (const c of entry?.state.clips ?? []) {
        if (c.source !== whole) continue
        const w = p.windows.find((x) => c.inTime >= x.start - 0.001 && c.outTime <= x.end + 0.001)
        c.source = w.name
        c.inTime = Math.round((c.inTime - w.start) * 1000) / 1000
        c.outTime = Math.round((c.outTime - w.start) * 1000) / 1000
      }
    }
    next.inputOrder = [...new Set([...(next.inputOrder ?? []), ...files.keys()])]
    return next
  })
  const turned = syncRotation(job, dir, new Set(job.edits.map((e) => e.id)))
  return `${files.size} excerpt(s), ${Math.round(bytes / 1e6)} MB${turned ? `, ${turned}` : ''}`
}

async function probe(job, file) {
  try {
    const out = await runChild(job, 'ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height:format=duration',
      '-of',
      'json',
      file,
    ])
    const j = JSON.parse(out)
    return {
      width: j.streams?.[0]?.width ?? null,
      height: j.streams?.[0]?.height ?? null,
      duration: Number(Number(j.format?.duration).toFixed(2)),
    }
  } catch {
    return null
  }
}

async function renderStep(job, dir) {
  const port = process.env.PORT ?? 3000
  const notes = []
  for (const e of job.edits) {
    if (job.targets && !job.targets.includes(e.id)) continue
    // Between reels too: a render the owner starts goes ahead of the next one.
    await waitTurn(job, dir)
    const saved = (readAve(job.project).edits ?? []).find((x) => x.id === e.id)
    if (!saved) throw new Error(`saved edit ${e.id} not found`)
    // The editor's own render route: the same MLT, bakes and quality as a render
    // started from the editor, so a reel renders exactly as it will when reopened.
    // `background` nices the bakes and melt.
    const res = await fetch(`http://127.0.0.1:${port}/api/projects/${encodeURIComponent(job.project)}/editor/render`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...saved.state, editId: e.id, quality: job.quality, background: true }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`render of ${e.id} refused: ${body.error ?? res.status}`)
    e.renderId = String(body.renderId)
    persist(dir, job)
    const t0 = performance.now()
    let r
    do {
      if (job._cancel) {
        killStage(job.project)
        throw new CancelledError()
      }
      await wait(POLL_MS)
      r = listRenders(job.project).find((x) => x.id === e.renderId)
    } while (r && r.status === 'running')
    e.renderStatus = r?.status ?? 'failed'
    e.renderMs = since(t0)
    e.output = r?.hasOutput
      ? await probe(job, path.join(projectPath(job.project), 'out', `render-${e.renderId}.mp4`))
      : null
    persist(dir, job)
    if (e.renderStatus !== 'completed')
      throw new Error(`render ${e.renderId} ${e.renderStatus} (see logs/render-${e.renderId}.txt)`)
    notes.push(`${e.id}: ${e.output?.width}x${e.output?.height}, ${e.output?.duration}s in ${e.renderMs}ms`)
  }
  return notes.join('; ')
}

// --- clean-up ---------------------------------------------------------------

/**
 * Remove reel edits from the clip's project, with their renders, and any
 * excerpt no remaining edit plays. `keep(edit)` says which edits stay. Returns
 * what was removed, for the log.
 */
function removeReels(project, clip, keep, extraFiles = []) {
  const projDir = projectPath(project)
  if (!existsSync(projDir)) return { edits: 0, files: 0 }
  let gone = []
  let renders = []
  updateAve(project, (ave) => {
    gone = (ave.edits ?? []).filter((e) => e.state?.reel?.clip === clip && !keep(e))
    const ids = new Set(gone.map((e) => e.id))
    ave.edits = (ave.edits ?? []).filter((e) => !ids.has(e.id))
    renders = (ave.renders ?? []).filter((r) => ids.has(r.editId))
    ave.renders = (ave.renders ?? []).filter((r) => !ids.has(r.editId))
    const used = new Set((ave.edits ?? []).flatMap((e) => (e.state?.clips ?? []).map((c) => c.source)))
    ave.inputOrder = (ave.inputOrder ?? []).filter((f) => used.has(f))
    return ave
  })
  let files = 0
  const rm = (p) => {
    if (existsSync(p)) {
      rmSync(p, { force: true })
      files++
    }
  }
  for (const r of renders) {
    rm(path.join(projDir, 'out', `render-${r.id}.mp4`))
    rm(path.join(projDir, 'logs', `render-${r.id}.txt`))
  }
  const ave = readAve(project)
  const used = new Set((ave.edits ?? []).flatMap((e) => (e.state?.clips ?? []).map((c) => c.source)))
  const pub = path.join(projDir, 'public')
  const prefix = `${clip.slice(-8)}-`
  for (const f of existsSync(pub) ? readdirSync(pub) : []) {
    const stem = f.replace(/\.subtitle\.srt$|\.mp4$/, '')
    if (f.startsWith(prefix) && !used.has(`${stem}.mp4`)) rm(path.join(pub, f))
  }
  for (const f of extraFiles) rm(path.join(pub, f))
  // Bakes of removed excerpts.
  const framed = path.join(projDir, '.ave', 'framed')
  for (const f of existsSync(framed) ? readdirSync(framed) : []) {
    const src = f.split('__').pop()
    if (src.startsWith(prefix) && !used.has(src)) rm(path.join(framed, f))
  }
  return { edits: gone.length, files }
}

async function runJob(job) {
  const dir = sourceDirFor(job.clip)
  job.status = 'running'
  job.startedAt = new Date().toISOString()
  persist(dir, job)
  log.info({ clip: job.clip, job: job.id, trigger: job.trigger }, `${job.clip}: reels started (${job.trigger})`)
  if (job.mode === 'rerender') return runRerender(job, dir)
  try {
    await step(job, dir, 'index', () => indexStep(job, dir))
    await step(job, dir, 'transcribe', () => transcribeStep(job, dir))
    if (!job.account) await step(job, dir, 'account', () => accountStep(job, dir))
    await step(job, dir, 'project', () => projectStep(job, dir))
    await step(job, dir, 'plan', () => planStep(job))
    await step(job, dir, 'excerpts', () => excerptStep(job, dir))
    if (job.picked) {
      job.edits = [...(job.carried ?? []), ...job.edits]
      delete job.carried
    }
    // No render here: the owner renders the reels they want, when they want.
    // The new reels replace the ones before them: a regenerate, not a pile-up.
    const mine = new Set(job.edits.map((e) => e.id))
    // A picked reel only adds: nothing earlier is replaced.
    const old = job.picked
      ? { edits: 0, files: 0 }
      : removeReels(job.project, job.clip, (e) => mine.has(e.id) || e.state?.reel?.job === job.id)
    if (old.edits)
      log.info(
        { clip: job.clip, job: job.id, ...old },
        `${job.clip}: replaced ${old.edits} earlier reel(s), ${old.files} file(s) removed`,
      )
    try {
      job.project = nameReelProject(dir, job.project, job.account, job.clip)
    } catch (err) {
      log.warn({ clip: job.clip, err: err.message }, `${job.clip}: reel project not renamed: ${err.message}`)
    }
    finish(job, dir, 'completed')
  } catch (err) {
    if (err instanceof SkipError && !job._cancel) {
      job.reason = err.message
      finish(job, dir, 'skipped')
      return
    }
    const cancelled = err instanceof CancelledError || job._cancel
    if (job.project) {
      // Whatever this job made goes; the reels from before it stay.
      const mine = new Set(job.edits.map((e) => e.id))
      const gone = removeReels(
        job.project,
        job.clip,
        (e) => !mine.has(e.id) && e.state?.reel?.job !== job.id,
        job.excerpts ?? [],
      )
      log.info(
        { clip: job.clip, job: job.id, ...gone },
        `${job.clip}: removed this job's partial output (${gone.edits} edit(s), ${gone.files} file(s))`,
      )
      const ave = readAve(job.project)
      if (!job.projectExisted && !(ave.edits ?? []).length) {
        rmSync(projectPath(job.project), { recursive: true, force: true })
        log.info(
          { clip: job.clip, job: job.id, project: job.project },
          `${job.clip}: removed empty project ${job.project}`,
        )
      }
    }
    finish(job, dir, cancelled ? 'cancelled' : 'failed', cancelled ? 'Cancelled.' : err.message)
  }
}

/** The re-render's own new renders: its targets that got one. */
const rendered = (job) => job.edits.filter((e) => (job.targets ?? []).includes(e.id) && e.renderId)

/** A re-render: restyle, render; on failure the earlier look and renders stay. */
async function runRerender(job, dir) {
  try {
    if (job.restyle !== false) await step(job, dir, 'restyle', () => restyleStep(job, dir))
    else syncRotation(job, dir, new Set(job.targets ?? job.edits.map((e) => e.id)))
    await step(job, dir, 'render', () => renderStep(job, dir))
    const dropped = dropOlderRenders(job)
    log.info(
      { clip: job.clip, job: job.id, dropped },
      `${job.clip}: re-rendered ${(job.targets ?? job.edits).length} reel(s), ${dropped} earlier render(s) removed`,
    )
    finish(job, dir, 'completed')
  } catch (err) {
    const cancelled = err instanceof CancelledError || job._cancel
    // The reels are the owner's finished ones: never removed here. Their look
    // goes back to what it was, and this run's partial renders go.
    if (job._before) {
      updateAve(job.project, (ave) => {
        for (const e of ave.edits ?? []) if (job._before[e.id]) e.state = job._before[e.id]
        const mine = new Set(rendered(job).map((e) => e.renderId))
        ave.renders = (ave.renders ?? []).filter((r) => !mine.has(String(r.id)))
        return ave
      })
      for (const e of rendered(job))
        rmSync(path.join(projectPath(job.project), 'out', `render-${e.renderId}.mp4`), { force: true })
    }
    finish(job, dir, cancelled ? 'cancelled' : 'failed', cancelled ? 'Cancelled.' : err.message)
  }
}

// --- automatic reels --------------------------------------------------------

/**
 * Freshly ingested clips: a clip-type decision and a moment index, and no reel
 * record yet. Only those, so turning this on never queues the whole back
 * catalogue (clips ingested before clip types have no clip-type.json).
 */
function scan() {
  for (const dir of listClipDirs()) {
    if (existsSync(journal(dir))) continue
    if (!existsSync(path.join(dir, 'clip-type.json')) || !existsSync(path.join(dir, 'highlights.json'))) continue
    const clip = path.basename(dir)
    if (active?.clip === clip || queue.some((q) => q.clip === clip)) continue
    const choice = accountForClip(dir)
    const auto = autoReelsFor(choice.account, { pick: choice.pick })
    try {
      if (auto.on) enqueueReels(clip, { account: choice.account ?? undefined, pick: choice.pick, trigger: 'auto' })
      else skipReels(clip, { reason: auto.reason, trigger: 'auto' })
    } catch (err) {
      log.warn({ clip, err: err.message }, `${clip}: automatic reels not queued: ${err.message}`)
    }
  }
}

/**
 * Start the queue: jobs a previous server left queued are queued again, ones it
 * left running are marked failed (their children died with it) and cleaned up.
 */
export function startReelQueue() {
  if (started) return
  started = true
  for (const dir of listClipDirs()) {
    for (const j of readJournal(dir)) {
      if (j.status === 'queued') {
        live.set(j.id, j)
        queue.push({ clip: j.clip, id: j.id })
      } else if (j.status === 'running') {
        if (j.project) removeReels(j.project, j.clip, (e) => e.state?.reel?.job !== j.id, j.excerpts ?? [])
        finish(j, dir, 'failed', 'The server stopped while this was running.')
      }
    }
    // Projects made before reel projects were named after their reels.
    const done = readJournal(dir).find(
      (j) => j.status === 'completed' && j.project && /-reels-[0-9a-f]{8}$/.test(j.project),
    )
    if (done) {
      try {
        nameReelProject(dir, done.project, done.account, done.clip)
      } catch (err) {
        log.warn({ clip: done.clip, err: err.message }, `${done.clip}: reel project not renamed: ${err.message}`)
      }
    }
  }
  queue.sort((a, b) => a.id.localeCompare(b.id))
  if (queue.length) log.info({ queued: queue.length }, `reel queue: ${queue.length} job(s) carried over`)
  setInterval(
    () => pump().catch((err) => log.error({ err: err.message }, `reel queue: ${err.message}`)),
    TICK_MS,
  ).unref()
  setInterval(() => {
    try {
      scan()
    } catch (err) {
      log.error({ err: err.message }, `reel scan failed: ${err.message}`)
    }
  }, SCAN_MS).unref()
  scan()
}
