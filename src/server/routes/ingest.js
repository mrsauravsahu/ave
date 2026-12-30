import { Router } from "express";
import { existsSync } from "fs";
import path from "path";
import {
  INGESTION_DIR,
  INPUT_DIR,
  LIBRARY_DIR,
  MEDIA_ROOT,
  STAGING_IS_INPUT,
  clearArtifact,
  describeSource,
  listInbox,
  listQuarantine,
  listSources,
  mediaAvailable,
  pairState,
  restoreFromQuarantine,
  sourceArtifactPath,
  sourceDirFor,
  stageForIngest,
} from "../lib/ingest.js";
import { dropDuration } from "../lib/clip-edits.js";
import { listSourceSegments } from "../lib/ingest-import.js";
import { getFrame } from "../lib/posters.js";
// The distributed runner is the only thing allowed to spawn a stage — it becomes
// `docker run` in phase 2 and a Jobs call in phase 3. ave calls it rather than
// growing a second way to start work.
import { getRun, listRuns, publicRun, startRun } from "../lib/runner.js";
import { logger } from "../lib/log.js";
// clip-categories: the categorise step after a successful ingest
import { categoriseAfterIngest } from "../lib/category-jobs.js";

const log = logger("ingest");

const router = Router();

// Stages the UI is allowed to trigger. `render` and `reconcile` are deliberately
// absent: rendering belongs to a project, and reconcile auto-ingests everything,
// which would take the choice away from the operator.
const STAGES = new Set(["ingest", "detect-speech", "transcribe", "index"]);

// Only these are servable. An open file server over the media root would expose
// the quarantine tree and the raw input dir. `master.mp4` is the full-quality
// camera file itself (renamed at ingest), so this is a multi-GB download.
const SERVABLE = new Set(["master.mp4", "proxy.mp4", "peaks.json", "speech.json", "segments.json", "clip-type.json", "highlights.json"]);

// What a forced re-run of a stage clears so the stage re-derives it. Only what
// the stage itself produces is listed: a forced `ingest` is a re-transcribe, not
// a re-ingest — the master, proxy, audio and peaks are kept, because re-deriving
// those would need the quarantined originals.
const FORCE_CLEARS = {
  "detect-speech": ["speech.json"],
  // The base pass is what segmentation reads, so it has to recompute segments
  // too: the moment boundaries move when the words do.
  // The clip type is cleared too: it decides how much of the clip is transcribed.
  ingest: ["clip-type.json", "transcript.base.json", "segments.json", "highlights.json"],
  transcribe: ["transcript.large.json"],
  // A forced index decides the type again from fresh signals; the transcript is
  // the ingest's to redo, so it is left alone.
  index: ["vad.json", "motion.json", "clip-type.json", "highlights.json"],
};

// GET /api/ingest — where the media root is and whether it is usable
router.get("/", (_req, res) => {
  res.json({
    mediaRoot: MEDIA_ROOT,
    // Where to paste. The two are the same unless AVE_MEDIA_INGESTION_DIR is set.
    ingestionDir: INGESTION_DIR,
    inputDir: INPUT_DIR,
    stagingIsInput: STAGING_IS_INPUT,
    libraryDir: LIBRARY_DIR,
    available: mediaAvailable(),
  });
});

// GET /api/ingest/inbox — MP4 + .LRF pairs waiting to be ingested
router.get("/inbox", (_req, res) => {
  res.json({ pairs: listInbox().map((p) => ({ ...p, duration: dropDuration(p) })) });
});

// GET /api/ingest/sources — everything already ingested
router.get("/sources", (_req, res) => {
  res.json({ sources: listSources() });
});

// GET /api/ingest/quarantine — sources whose ingest failed, one dir each
router.get("/quarantine", (_req, res) => {
  res.json({ items: listQuarantine() });
});

// POST /api/ingest/quarantine/:id/retry — move a failed source back into input/
// and ingest it again. Whether it fails again is the stage's call, not this one.
router.post("/quarantine/:id/retry", (req, res) => {
  const id = path.basename(String(req.params.id));
  const restored = restoreFromQuarantine(id);
  if (!restored) return res.status(404).json({ error: "No such quarantined source" });
  const { run, started } = startRun("ingest", id);
  res.status(started ? 202 : 200).json({ started, restored, run: publicRun(run) });
});

// GET /api/ingest/sources/:id
router.get("/sources/:id", (req, res) => {
  const dir = sourceDirFor(req.params.id);
  if (!dir) return res.status(404).json({ error: "No such source" });
  res.json(describeSource(path.basename(dir)));
});

// GET /api/ingest/sources/:id/transcript?pass=base|large
router.get("/sources/:id/transcript", (req, res) => {
  const pass = req.query.pass === "large" ? "large" : "base";
  const file = sourceArtifactPath(req.params.id, `transcript.${pass}.json`);
  if (!existsSync(file)) return res.status(404).json({ error: `No ${pass} transcript` });
  res.sendFile(file);
});

// GET /api/ingest/sources/:id/segments — kept moments, with the words spoken in
// each one, so they can be reviewed and chosen before any project exists.
// Declared before /:artifact, which would otherwise swallow "segments".
router.get("/sources/:id/segments", (req, res) => {
  try {
    res.json(listSourceSegments(req.params.id));
  } catch (err) {
    res.status(err.status ?? 500).json({ error: err.message });
  }
});

// GET /api/ingest/sources/:id/frames/:time — a small JPEG of the proxy at that
// second (what a moment looks like; the moments list shows one per moment).
router.get("/sources/:id/frames/:time", async (req, res) => {
  const t = Number(req.params.time.replace(/\.jpg$/, ""));
  if (!Number.isFinite(t) || t < 0) return res.status(400).json({ error: "time must be seconds" });
  const proxy = sourceArtifactPath(req.params.id, "proxy.mp4");
  if (!existsSync(proxy)) return res.status(404).json({ error: "Not found" });
  try {
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.sendFile(await getFrame(proxy, t));
  } catch (err) {
    res.status(404).json({ error: "No frame available" });
  }
});

// GET /api/ingest/sources/:id/:artifact — proxy.mp4, peaks.json, speech.json
router.get("/sources/:id/:artifact", (req, res) => {
  const { artifact } = req.params;
  if (!SERVABLE.has(artifact)) return res.status(404).json({ error: "Not servable" });
  const file = sourceArtifactPath(req.params.id, artifact);
  if (!existsSync(file)) return res.status(404).json({ error: "Not found" });
  // sendFile handles byte ranges, which is what lets the phone seek the proxy.
  res.sendFile(file);
});

// POST /api/ingest/runs — start a stage: { stage, arg }
router.post("/runs", (req, res) => {
  const { stage, arg, force } = req.body ?? {};
  if (!STAGES.has(stage)) {
    return res.status(400).json({ error: `stage must be one of ${[...STAGES].join(", ")}` });
  }
  if (!arg) return res.status(400).json({ error: "arg is required" });

  // Re-running means asking for a fresh answer, but every stage short-circuits on
  // an existing output. Clear that output first so the stage itself keeps its
  // "already done, do nothing" behaviour instead of growing a --force flag.
  if (force) {
    for (const artifact of FORCE_CLEARS[stage] ?? []) {
      try {
        clearArtifact(String(arg), artifact);
      } catch (err) {
        return res.status(400).json({ error: err.message });
      }
    }
  }

  if (stage === "ingest") {
    // The disabled button is a courtesy, not a guarantee — the file can still be
    // growing when the request lands. Re-check here, because the cost of getting
    // it wrong is a silently truncated master.
    const pair = pairState(String(arg));
    if (pair?.copying) {
      return res.status(409).json({ error: "Still being copied — wait for it to finish" });
    }
  }

  // The stage only ever looks in $AVE_MEDIA/input, so a pasted pair is moved
  // there first. Done here rather than in the stage: keeping the stage's reach
  // inside the media root is what lets it run unchanged in a container.
  if (stage === "ingest") {
    try {
      const moved = stageForIngest(String(arg));
      if (moved.length) log.info({ moved }, `staged ${moved.join(", ")} -> input/`);
    } catch (err) {
      return res.status(500).json({ error: `could not stage files: ${err.message}` });
    }
  }

  // No env fixup: runner spawns with this process's env, and lib.sh derives the
  // same paths from the same vars.
  const { run, started } = startRun(stage, String(arg));
  // clip-categories: categorise the clip once this ingest succeeds (background, non-blocking).
  if (started) categoriseAfterIngest(run);
  res.status(started ? 202 : 200).json({ started, run: publicRun(run) });
});

// GET /api/ingest/runs — recent runs, newest first
router.get("/runs", (_req, res) => {
  res.json({ runs: listRuns().map(publicRun) });
});

// GET /api/ingest/runs/:id — progress and log tail for one run
router.get("/runs/:id", (req, res) => {
  const run = getRun(req.params.id);
  if (!run) return res.status(404).json({ error: "No such run" });
  res.json(publicRun(run));
});

export default router;
