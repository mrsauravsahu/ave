import { Router } from "express";
import multer from "multer";
import { readdirSync, existsSync, mkdirSync, cpSync, rmSync, statSync, renameSync, unlinkSync, copyFileSync, utimesSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { projectPath, runStage } from "../lib/pipeline.js";
import { moveDir, moveFile } from "../lib/move.js";
import { sendPoster } from "../lib/posters.js";
import { CLIPS_DIR, clipDirFor, clipPath, listClipDirs, masterOf, readSourceMeta, saveNameFor } from "../lib/clip-edits.js";
import { ensureRealMp4, asMp4Name } from "../lib/video.js";
import { logger } from "../lib/log.js";

const log = logger("library");

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const LIBRARY_DIR = path.join(REPO_ROOT, "library");
const STICKIES_DIR = path.join(LIBRARY_DIR, ".stickies");
const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i;

const router = Router();

const upload = multer({ dest: path.join(REPO_ROOT, ".uploads") });

/** A name that does not already exist in `dir`, by suffixing -2, -3, ... */
function freeName(dir, fileName) {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, -ext.length || undefined);
  let candidate = fileName;
  let n = 2;
  while (existsSync(path.join(dir, candidate))) candidate = `${stem}-${n++}${ext}`;
  return candidate;
}

/**
 * Take clips out of the pool and into a sticky, under the file name each arrived
 * with. Filing is a move: the clip leaves the pool rather than being duplicated,
 * and the sticky stays a flat list of videos beside the projects.
 *
 * Anything the clip carried besides its media — transcripts, segments, the
 * original — follows into `__ingestion/<id>/` rather than being discarded, so
 * filing a clip into an idea cannot quietly throw away an hour of transcription.
 */
function fileIntoSticky(stickyDir, keys) {
  const moved = [];
  for (const key of keys) {
    const clipDir = clipDirFor(key);
    if (!clipDir) continue;
    const media = masterOf(clipDir);
    if (!media) continue;
    const name = freeName(stickyDir, saveNameFor(clipDir) ?? `master${path.extname(media)}`);
    try {
      moveFile(media, path.join(stickyDir, name));
      const rest = readdirSync(clipDir);
      if (rest.length) {
        moveDir(clipDir, path.join(stickyDir, "__ingestion", path.basename(clipDir)));
      }
      moved.push(name);
    } catch (err) {
      log.error({ key, err: err.message }, `failed to file ${key}: ${err.message}`);
    }
  }
  return moved;
}

// GET /api/library — list stickies, newest first
router.get("/", (_req, res) => {
  if (!existsSync(STICKIES_DIR)) return res.json([]);

  const limit = parseInt(_req.query.limit) || 0;

  const stickies = readdirSync(STICKIES_DIR)
    .filter((d) => {
      const dir = path.join(STICKIES_DIR, d);
      return statSync(dir).isDirectory() && existsSync(path.join(dir, 'meta.json'));
    })
    .map((d) => {
      const dir = path.join(STICKIES_DIR, d);
      const st = statSync(dir);
      const videos = readdirSync(dir).filter((f) => VIDEO_RE.test(f));
      const meta = readMeta(dir);
      return { name: d, createdAt: st.birthtime.toISOString(), title: meta.title || null, videos, videoTimestamps: meta.videoTimestamps || {} };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  res.json(limit > 0 ? stickies.slice(0, limit) : stickies);
});

// GET /api/library/inbox — paginated list of clips in the pool
// Named "inbox" because the filing sheets were written against it, but the pool
// is the one place clips live now: a successful ingest promotes into it, so this
// is the same list /api/library/clips serves in the shape those sheets expect.
router.get("/inbox", (_req, res) => {
  const offset = Math.max(0, parseInt(_req.query.offset) || 0);
  const limit = Math.max(1, Math.min(200, parseInt(_req.query.limit) || 50));

  const all = listClipDirs()
    .map((dir) => {
      const id = path.basename(dir);
      const meta = readSourceMeta(dir) ?? {};
      const master = masterOf(dir);
      const st = statSync(master);
      return {
        name: id,
        originalName: meta.originalName ?? null,
        size: st.size,
        modifiedAt: st.mtime.toISOString(),
        createdAt: statSync(dir).birthtime.toISOString(),
        sidecarExt: existsSync(path.join(dir, "master.srt")) ? "SRT" : null,
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));

  res.json({ files: all.slice(offset, offset + limit), total: all.length });
});

// GET /api/library/inbox/:clip — serve a clip's media
router.get("/inbox/:filename", (req, res) => {
  const filePath = clipPath(req.params.filename);
  if (!filePath) return res.status(404).json({ error: "File not found" });
  res.sendFile(filePath);
});

// POST /api/library/new-sticky — create an empty sticky (no clips required)
router.post("/new-sticky", (req, res) => {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const stickyName = `sticky-${ts}`;
  const stickyDir = path.join(STICKIES_DIR, stickyName);
  mkdirSync(stickyDir, { recursive: true });
  const st = statSync(stickyDir);
  res.status(201).json({ name: stickyName, createdAt: st.birthtime.toISOString(), title: null, videos: [] });
});

// POST /api/library/inbox-to-sticky — move clips out of the pool into a new sticky
router.post("/inbox-to-sticky", (req, res) => {
  const { files } = req.body || {};
  if (!Array.isArray(files) || !files.length) return res.status(400).json({ error: "files array required" });

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const stickyName = `sticky-${ts}`;
  const stickyDir = path.join(STICKIES_DIR, stickyName);
  mkdirSync(stickyDir, { recursive: true });

  const moved = fileIntoSticky(stickyDir, files);

  const st = statSync(stickyDir);
  res.status(201).json({ name: stickyName, createdAt: st.birthtime.toISOString(), title: null, videos: moved });
});

function readMeta(dir) {
  const p = path.join(dir, "meta.json");
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf-8")) : {}; } catch { return {}; }
}

function writeMeta(dir, meta) {
  writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2), "utf-8");
}

function saveTimestampsToMeta(dir, files, timestamps) {
  if (!timestamps.length) return;
  const meta = readMeta(dir);
  meta.videoTimestamps = meta.videoTimestamps || {};
  for (let i = 0; i < files.length; i++) {
    const ms = Number(timestamps[i]);
    if (ms && !isNaN(ms)) meta.videoTimestamps[files[i]] = ms;
  }
  writeMeta(dir, meta);
}

function applyUtimes(dir, videoTimestamps) {
  for (const [filename, ms] of Object.entries(videoTimestamps)) {
    const filePath = path.join(dir, filename);
    if (existsSync(filePath)) {
      try { utimesSync(filePath, ms / 1000, ms / 1000); } catch {}
    }
  }
}

// POST /api/library — upload videos, auto-create a sticky
router.post("/", upload.array("videos", 20), async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: "at least one video file is required" });

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const stickyName = `sticky-${ts}`;
  const stickyDir = path.join(STICKIES_DIR, stickyName);
  mkdirSync(stickyDir, { recursive: true });

  let timestamps = [];
  try { timestamps = JSON.parse(req.body?.timestamps || "[]"); } catch {}

  const videos = [];
  for (let i = 0; i < req.files.length; i++) {
    const file = req.files[i];
    const fileName = asMp4Name(file.originalname);
    const dest = path.join(stickyDir, fileName);
    try {
      const src = await ensureRealMp4(file.path);
      moveFile(src, dest);
      videos.push(fileName);
      const ms = Number(timestamps[i]);
      if (ms && !isNaN(ms)) utimesSync(dest, ms / 1000, ms / 1000);
    } catch (err) {
      log.error({ file: file.originalname, err: err.message }, `failed to convert ${file.originalname}: ${err.message}`);
    }
  }

  saveTimestampsToMeta(stickyDir, videos, timestamps);

  const st = statSync(stickyDir);
  res.status(201).json({ name: stickyName, createdAt: st.birthtime.toISOString(), videos });
});

// POST /api/library/:sticky/videos — upload video files directly into an existing sticky
router.post("/:sticky/videos", upload.array("videos", 20), async (req, res) => {
  const dir = path.join(STICKIES_DIR, req.params.sticky);
  if (!existsSync(dir)) return res.status(404).json({ error: "Sticky not found" });
  if (!req.files?.length) return res.status(400).json({ error: "at least one video file is required" });

  let timestamps = [];
  try { timestamps = JSON.parse(req.body?.timestamps || "[]"); } catch {}

  const added = [];
  for (let i = 0; i < req.files.length; i++) {
    const file = req.files[i];
    const fileName = asMp4Name(file.originalname);
    const dest = path.join(dir, fileName);
    try {
      const src = await ensureRealMp4(file.path);
      moveFile(src, dest);
      added.push(fileName);
      const ms = Number(timestamps[i]);
      if (ms && !isNaN(ms)) utimesSync(dest, ms / 1000, ms / 1000);
    } catch (err) {
      log.error({ file: file.originalname, err: err.message }, `failed to convert ${file.originalname}: ${err.message}`);
    }
  }

  saveTimestampsToMeta(dir, added, timestamps);

  res.status(201).json({ added });
});

// POST /api/library/:sticky/apply-timestamps — reapply stored original timestamps to video files
router.post("/:sticky/apply-timestamps", (req, res) => {
  const dir = path.join(STICKIES_DIR, req.params.sticky);
  if (!existsSync(dir)) return res.status(404).json({ error: "Sticky not found" });
  const meta = readMeta(dir);
  const videoTimestamps = meta.videoTimestamps || {};
  if (!Object.keys(videoTimestamps).length) return res.status(400).json({ error: "No timestamps stored for this sticky" });
  applyUtimes(dir, videoTimestamps);
  res.json({ applied: Object.keys(videoTimestamps) });
});

// POST /api/library/:sticky/add-from-inbox — move clips out of the pool into an existing sticky
router.post("/:sticky/add-from-inbox", (req, res) => {
  const dir = path.join(STICKIES_DIR, req.params.sticky);
  if (!existsSync(dir)) return res.status(404).json({ error: "Sticky not found" });

  const { files } = req.body || {};
  if (!Array.isArray(files) || !files.length) return res.status(400).json({ error: "files array required" });

  res.json({ added: fileIntoSticky(dir, files) });
});

// GET /api/library/:sticky — get a single sticky
router.get("/:sticky", (req, res) => {
  const dir = path.join(STICKIES_DIR, req.params.sticky);
  if (!existsSync(dir)) return res.status(404).json({ error: "Sticky not found" });
  const st = statSync(dir);
  const videos = readdirSync(dir).filter((f) => VIDEO_RE.test(f));
  const meta = readMeta(dir);
  res.json({ name: req.params.sticky, createdAt: st.birthtime.toISOString(), title: meta.title || null, videos, videoTimestamps: meta.videoTimestamps || {} });
});

// PATCH /api/library/:sticky — rename a sticky
router.patch("/:sticky", (req, res) => {
  const dir = path.join(STICKIES_DIR, req.params.sticky);
  if (!existsSync(dir)) return res.status(404).json({ error: "Sticky not found" });

  const { title } = req.body || {};
  if (typeof title !== "string") return res.status(400).json({ error: "title is required" });

  const meta = readMeta(dir);
  meta.title = title;
  writeMeta(dir, meta);
  res.json({ ok: true });
});

// GET /api/library/:sticky/videos/:filename — serve a video file
router.get("/:sticky/videos/:filename", (req, res) => {
  const filePath = path.join(STICKIES_DIR, req.params.sticky, req.params.filename);
  if (!existsSync(filePath)) return res.status(404).json({ error: "File not found" });
  res.sendFile(filePath);
});

// GET /api/library/:sticky/videos/:filename/poster — cached first frame for thumbnails
router.get("/:sticky/videos/:filename/poster", (req, res) => {
  const filePath = path.join(STICKIES_DIR, path.basename(req.params.sticky), path.basename(req.params.filename));
  sendPoster(res, filePath);
});

export default router;
