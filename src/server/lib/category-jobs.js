// The one queue that categorises library clips (lib/clip-categories.js).
//
// Three ways in, one worker:
//   ingest      a clip that just landed (routes/ingest.js, after its run succeeds)
//   backfill    every clip without a categories.json, oldest first
//   manual      "Recategorise" on a clip page: goes to the front
//
// One clip at a time. Ingest and backfill are background work: they wait while
// the owner's own work runs (a render, an ingest stage, a GenAI or whisper job,
// a quick action) and the vision model is left alone. A manual run is the owner
// asking, so it goes first and does not wait. ffmpeg runs niced; the model call
// is one HTTP request per still pair.

import path from "path";
import { listRuns } from "./runner.js";
import { anyClipBusy, clipDirFor, listClipDirs } from "./clip-edits.js";
import { subtitlesBusy } from "./clip-subtitles.js";
import { categoriseClip, readCategories } from "./clip-categories.js";
import { runningGenaiJobIds } from "./genai-jobs.js";
import { aiEnabled } from "./features.js";
import { logger, since } from "./log.js";
import { runningProjects } from "./pipeline.js";

const log = logger("categories");

const TICK_MS = 3000;
// A clip that fails is not retried by the same backfill: a model that is down
// would otherwise spin through the whole library every tick.
const queue = []; // { id, trigger }
let active = null; // { id, trigger, startedAt }
let timer = null;
const state = {
  backfill: null, // { startedAt, total, done, failed, finishedAt }
  deferred: null, // { reason, since }
  last: null, // { id, primary, ms, at } or { id, error, at }
};

// ave-ready-reels keeps the same "is the owner busy" check for its reel queue.
// Use it when it is exported, so there is one definition of busy; otherwise the
// same checks are made here. Its "paused" (reels paused in Settings) is about
// reels only, so it does not hold categorising back.
let sharedBusy = null;
import("./reel-jobs.js")
  .then((m) => {
    sharedBusy = m.systemBusyReason ?? null;
  })
  .catch(() => {});

let editorPreparing = () => [];
import("../routes/editor.js").then((m) => { editorPreparing = m.rendersPreparing ?? (() => []); }).catch(() => {});

/** Why background categorising has to wait right now, or null. */
export function busyReason() {
  if (sharedBusy) {
    const r = sharedBusy();
    return r === "paused" ? null : r;
  }
  const renders = runningProjects();
  if (renders.length) return `a render or stage is running (${renders[0]})`;
  const preparing = editorPreparing();
  if (preparing.length) return `a render is being prepared (${preparing[0]})`;
  const stage = listRuns().find((r) => r.state === "running");
  if (stage) return `an ingest stage is running (${stage.stage} ${stage.arg})`;
  if (runningGenaiJobIds().length) return "a GenAI run is going";
  if (subtitlesBusy()) return "a clip is being transcribed";
  if (anyClipBusy()) return "a quick action is running";
  return null;
}

/** Queue one clip. A manual ask moves it to the front; anything else keeps its place. */
export function enqueueCategorise(key, { trigger = "manual" } = {}) {
  const dir = clipDirFor(key);
  if (!dir) return null;
  const id = path.basename(dir);
  if (active?.id === id) return { id, status: "running" };
  const at = queue.findIndex((q) => q.id === id);
  if (trigger === "manual") {
    if (at >= 0) queue.splice(at, 1);
    queue.unshift({ id, trigger });
  } else if (at < 0) {
    queue.push({ id, trigger });
  }
  log.info({ clip: id, trigger }, `queued ${id} (${trigger}), ${queue.length} waiting`);
  kick();
  return { id, status: "queued", position: queue.findIndex((q) => q.id === id) + 1 };
}

/** Queue every clip with no categories yet. Returns how many were added. */
export function startBackfill() {
  const todo = listClipDirs()
    .filter((d) => !readCategories(d))
    .map((d) => path.basename(d))
    .filter((id) => id !== active?.id && !queue.some((q) => q.id === id));
  for (const id of todo) queue.push({ id, trigger: "backfill" });
  const running = state.backfill && !state.backfill.finishedAt;
  if (running) state.backfill.total += todo.length;
  else state.backfill = { startedAt: new Date().toISOString(), total: todo.length, done: 0, failed: 0, finishedAt: todo.length ? null : new Date().toISOString() };
  log.info({ added: todo.length }, `backfill: ${todo.length} clip(s) without categories queued`);
  kick();
  return todo.length;
}

/** A clip's place in the queue, for its page. */
export function categoryJobFor(id) {
  if (active?.id === id) return { status: "running", trigger: active.trigger, startedAt: active.startedAt };
  const at = queue.findIndex((q) => q.id === id);
  if (at >= 0) return { status: "queued", trigger: queue[at].trigger, position: at + 1, deferred: state.deferred };
  return null;
}

/** The queue as the backfill route reports it. */
export function categoryQueueStatus() {
  const clips = listClipDirs();
  const categorised = clips.filter((d) => readCategories(d)).length;
  return {
    clips: clips.length,
    categorised,
    uncategorised: clips.length - categorised,
    active: active ? { ...active } : null,
    queued: queue.length,
    deferred: state.deferred,
    backfill: state.backfill,
    last: state.last,
  };
}

function kick() {
  setTimeout(tick, 0);
}

async function tick() {
  if (active || !queue.length) return;
  const next = queue[0];
  if (next.trigger !== "manual") {
    const reason = busyReason();
    if (reason) {
      if (state.deferred?.reason !== reason) {
        log.info({ reason, queued: queue.length }, `waiting: ${reason} (${queue.length} clip(s) queued)`);
        state.deferred = { reason, since: new Date().toISOString() };
      }
      return;
    }
  }
  if (state.deferred) {
    log.info(`resuming after waiting on: ${state.deferred.reason}`);
    state.deferred = null;
  }
  queue.shift();
  active = { id: next.id, trigger: next.trigger, startedAt: new Date().toISOString() };
  const t0 = performance.now();
  try {
    const dir = clipDirFor(next.id);
    if (!dir) throw new Error("the clip is gone (moved into a project?)");
    const r = await categoriseClip(dir);
    state.last = { id: next.id, primary: r.primary, secondary: r.secondary, ms: r.ms, at: r.at };
    if (next.trigger === "backfill" && state.backfill) state.backfill.done++;
  } catch (err) {
    state.last = { id: next.id, error: err.message, at: new Date().toISOString() };
    if (next.trigger === "backfill" && state.backfill) state.backfill.failed++;
    log.warn({ clip: next.id, err: err.message }, `${next.id}: could not categorise (${err.message}) after ${since(t0)}ms`);
  } finally {
    active = null;
  }
  const b = state.backfill;
  if (b && !b.finishedAt && next.trigger === "backfill") {
    log.info({ done: b.done, failed: b.failed, total: b.total }, `backfill: ${b.done + b.failed}/${b.total}`);
    if (!queue.some((q) => q.trigger === "backfill")) {
      b.finishedAt = new Date().toISOString();
      log.info({ done: b.done, failed: b.failed }, `backfill finished: ${b.done} categorised, ${b.failed} failed`);
    }
  }
  if (queue.length) kick();
}

/**
 * Start the worker. With AVE_CATEGORIES_BACKFILL=1 the backfill starts too;
 * otherwise it waits to be asked (POST /api/library/category-backfill), so a
 * server start does not set the vision model reading the whole library.
 */
export function startCategoryQueue() {
  if (timer) return;
  timer = setInterval(() => tick().catch((err) => log.error({ err: err.message }, `tick failed: ${err.message}`)), TICK_MS);
  timer.unref?.();
  if (/^(1|true|yes)$/i.test(process.env.AVE_CATEGORIES_BACKFILL ?? "")) startBackfill();
}

/**
 * The ingest step: once an ingest run succeeds, its clip (promoted into clips/
 * with its proxy) is queued as background work. Never blocks the run, and a
 * failed run queues nothing. Index and reconcile runs are not hooked; a clip
 * they bring in is picked up by the next backfill.
 */
export function categoriseAfterIngest(run) {
  if (!aiEnabled() || !run || run.stage !== "ingest" || !run.promise) return;
  run.promise
    .then(() => {
      if (!enqueueCategorise(run.arg, { trigger: "ingest" })) log.warn({ arg: run.arg }, `ingest of ${run.arg} succeeded but no clip dir resolves for it; not categorised`);
    })
    .catch(() => {});
}
