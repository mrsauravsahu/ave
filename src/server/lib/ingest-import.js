import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "fs";
import path from "path";
import { LIBRARY_DIR, sourceDirFor } from "./ingest.js";
import { projectPath } from "./pipeline.js";
import { updateAve } from "./ave-project.js";
import { buildSrt, transcriptToSrtEntries } from "./srt.js";

// Turning an ingested source into a project is a MOVE, not a copy: projects are
// the long-term storage, so the master leaves the ingestion library rather than
// being duplicated at 15 GB a time. The source dir disappears from the ingest
// view for free, because listSources() enumerates directories.
//
// The master is never re-cut. Each kept segment becomes an editor clip with
// inTime/outTime over the one moved file, which routes/editor.js already emits
// as <entry in= out=> against a shared producer (docs/functional/render-and-export/mlt/examples/02-multiple-cuts).
// Boundaries stay adjustable because nothing was baked into bytes.

/** Everything that is not the master goes here, keeping the project self-contained. */
export const INGESTION_SUBDIR = "__ingestion";

export function sourceDir(id) {
  // Resolves by id or by original file name, so a caller that still has the
  // name (the drop dir, the CLI) works the same as one holding the id.
  return sourceDirFor(id) ?? path.join(LIBRARY_DIR, path.basename(id));
}

/**
 * Move within a filesystem, fall back to copy+unlink across one: AVE_MEDIA is
 * routinely a different mount from the projects tree, where rename() gives EXDEV.
 */
function moveFile(src, dest) {
  if (!existsSync(src)) return false;
  mkdirSync(path.dirname(dest), { recursive: true });
  try {
    renameSync(src, dest);
  } catch (err) {
    if (err.code !== "EXDEV") throw err;
    copyFileSync(src, dest);
    unlinkSync(src);
  }
  return true;
}

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, "utf-8"));
  } catch {
    return null;
  }
}

/**
 * Pick the segments to import. "all" keeps every kept moment; an array of
 * indexes keeps just those, in the order segments.py emitted them so the
 * timeline stays chronological no matter what order they were tapped in.
 */
export function selectSegments(segments, selection) {
  if (selection === "all" || selection == null) return segments.map((s, i) => ({ ...s, index: i }));
  if (!Array.isArray(selection)) throw Object.assign(new Error("segments must be \"all\" or an array of indexes"), { status: 400 });

  const wanted = new Set();
  for (const raw of selection) {
    const i = Number(raw);
    if (!Number.isInteger(i) || i < 0 || i >= segments.length) {
      throw Object.assign(new Error(`segment index out of range: ${raw}`), { status: 400 });
    }
    wanted.add(i);
  }
  return segments.map((s, i) => ({ ...s, index: i })).filter((s) => wanted.has(s.index));
}

/** Continue the existing clip-N numbering rather than colliding with it. */
function nextClipNumber(clips) {
  let max = -1;
  for (const c of clips) {
    const m = /^clip-(\d+)$/.exec(c.id ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/**
 * Move an ingested source into a project and turn its kept segments into clips.
 *
 * Order matters for a crash: the derived artifacts go first, the master last,
 * so an interrupted import leaves the master where the ingest view still
 * accounts for it. Re-running finishes the job — every step tolerates a file
 * that already reached its destination.
 */
export function importSourceToProject(sourceId, projectName, { segments: selection = "all" } = {}) {
  const srcDir = sourceDir(sourceId);
  if (!existsSync(srcDir)) {
    throw Object.assign(new Error(`Ingested source not found: ${sourceId}`), { status: 404 });
  }
  // The id, not whatever the caller addressed the source by, is what the project
  // file and the __ingestion dir are named — so a project never carries a file
  // name as its identity.
  const id = path.basename(srcDir);

  const projDir = projectPath(projectName);
  if (!existsSync(projDir)) {
    throw Object.assign(new Error("Project not found"), { status: 404 });
  }

  const master = path.join(srcDir, "master.mp4");
  const videoName = `${id}.mp4`;
  const destVideo = path.join(projDir, "public", videoName);
  if (!existsSync(master) && !existsSync(destVideo)) {
    throw Object.assign(new Error(`Source has no master.mp4: ${id}`), { status: 409 });
  }
  if (existsSync(destVideo) && existsSync(master)) {
    throw Object.assign(new Error(`Project already has an input named ${videoName}`), { status: 409 });
  }

  const segDoc = readJson(path.join(srcDir, "segments.json"));
  const allSegments = segDoc?.segments ?? [];
  if (allSegments.length === 0) {
    throw Object.assign(new Error(`Source has no segments yet: ${id}`), { status: 409 });
  }
  const chosen = selectSegments(allSegments, selection);
  if (chosen.length === 0) {
    throw Object.assign(new Error("no segments selected"), { status: 400 });
  }

  // 1. Derived artifacts -> __ingestion/<id>/, so the project owns the whole
  //    provenance: transcripts, peaks, speech verdict, and the proxy for scrubbing.
  const ingestDest = path.join(projDir, INGESTION_SUBDIR, id);
  const movedArtifacts = [];
  for (const file of readdirSync(srcDir)) {
    if (file === "master.mp4") continue;
    if (moveFile(path.join(srcDir, file), path.join(ingestDest, file))) movedArtifacts.push(file);
  }

  // 2. Subtitles, from the transcript ingest already produced. Without this the
  //    project's subtitle stage re-runs whisper over audio that is already
  //    transcribed, which is the slowest thing in the pipeline.
  let srt = false;
  const transcript =
    readJson(path.join(ingestDest, "transcript.large.json")) ??
    readJson(path.join(ingestDest, "transcript.base.json"));
  const entries = transcript ? transcriptToSrtEntries(transcript) : [];
  if (entries.length > 0) {
    writeFileSync(path.join(projDir, "public", `${id}.subtitle.srt`), buildSrt(entries), "utf-8");
    srt = true;
  }

  // 3. The master itself.
  moveFile(master, destVideo);

  // 4. The source dir is only removed when empty, so anything unexpected left
  //    behind is preserved rather than silently deleted.
  try {
    if (existsSync(srcDir) && readdirSync(srcDir).length === 0) rmdirSync(srcDir);
  } catch {}

  // 5. Segments -> clips over the single moved file, appended to the timeline
  //    in ave.json.
  let added = [];
  updateAve(projectName, (ave) => {
    let n = nextClipNumber(ave.clips ?? []);
    added = chosen.map((s) => ({
      id: `clip-${n++}`,
      source: videoName,
      inTime: s.start,
      outTime: s.end,
    }));
    ave.clips = [...(ave.clips ?? []), ...added];
    return ave;
  });

  return {
    input: videoName,
    sourceId: id,
    clipsAdded: added.length,
    segmentsAvailable: allSegments.length,
    keptDuration: Number(added.reduce((t, c) => t + (c.outTime - c.inTime), 0).toFixed(3)),
    srt,
    ingestion: `${INGESTION_SUBDIR}/${id}`,
    artifacts: movedArtifacts.sort(),
  };
}

/**
 * Segments as the ingest UI wants them: the kept moments of a source, with
 * enough context to preview and choose before a project exists.
 */
export function listSourceSegments(sourceId) {
  const dir = sourceDir(sourceId);
  if (!existsSync(dir)) {
    throw Object.assign(new Error(`Ingested source not found: ${sourceId}`), { status: 404 });
  }
  const id = path.basename(dir);
  const doc = readJson(path.join(dir, "segments.json"));
  if (!doc) {
    throw Object.assign(new Error(`Source has no segments yet: ${id}`), { status: 404 });
  }

  const transcript =
    readJson(path.join(dir, "transcript.large.json")) ?? readJson(path.join(dir, "transcript.base.json"));
  const lines = transcriptToSrtEntries(transcript ?? {});

  const segments = (doc.segments ?? []).map((s, index) => ({
    index,
    start: s.start,
    end: s.end,
    duration: s.duration,
    // What is said inside the moment, so the list is readable without playing it.
    text: lines
      .filter((l) => l.end > s.start && l.start < s.end)
      .map((l) => l.text)
      .join(" ")
      .trim(),
  }));

  return {
    sourceId: id,
    sourceDuration: doc.source_duration ?? null,
    keptDuration: doc.kept_duration ?? null,
    mergeGap: doc.merge_gap ?? null,
    bufferPre: doc.buffer_pre ?? null,
    bufferPost: doc.buffer_post ?? null,
    hasMaster: existsSync(path.join(dir, "master.mp4")),
    proxy: existsSync(path.join(dir, "proxy.mp4")) ? `/api/ingest/sources/${id}/proxy.mp4` : null,
    total: segments.length,
    segments,
  };
}
