import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync } from "fs";
import { randomBytes } from "crypto";
import path from "path";

// The ingestor and ave are one product with one UI, so ave reads the same media
// root the stages do. AVE_MEDIA is the only knob: on the Pi and in Kubernetes it
// becomes /media, and nothing here changes.
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
export const MEDIA_ROOT = process.env.AVE_MEDIA
  ? path.resolve(process.env.AVE_MEDIA)
  : path.join(REPO_ROOT, "library");

// Where the stages read from. This never moves: a stage's whole contract is that
// it touches nothing outside AVE_MEDIA, which is what makes it a container command.
export const INPUT_DIR = path.join(MEDIA_ROOT, "input");
// Staging: a source is here only while it is being ingested.
export const LIBRARY_DIR = path.join(MEDIA_ROOT, "staging");
export const QUARANTINE_DIR = path.join(MEDIA_ROOT, "quarantine");

// Where a clip lives once it is worth watching: one dir per source, named by its
// uuid, holding `master.mp4` and a `source.json`. This is the destination for a
// successful ingest, and also where clips uploaded or imported by hand sit, so
// both kinds of footage have the same shape and one list can show them all.
export const CLIPS_DIR = path.join(MEDIA_ROOT, "sources");

// Where a human pastes footage — a card mount, a share, a scratch dir. It is a
// staging area outside the media root, so ave moves a pair into INPUT_DIR before
// running the stage rather than teaching the stage about a second location.
export const INGESTION_DIR = path.resolve(
  process.env.AVE_MEDIA_INGESTION_DIR || INPUT_DIR
);

/** True when pasting and staging are the same place, so no move is needed. */
export const STAGING_IS_INPUT = path.resolve(INGESTION_DIR) === path.resolve(INPUT_DIR);

// Artifacts ingest is expected to leave behind. `speech.json` is deliberately not
// in this list: it comes from a separate stage, so a source without it is fully
// ingested, not half-done.
const ARTIFACTS = [
  "master.mp4",
  "proxy.mp4",
  "audio.16k.wav",
  "peaks.json",
  "transcript.base.json",
  "segments.json",
];

const MASTER_RE = /\.(mp4|mov)$/i;

// A 10 GB master takes minutes to land. While it is still being written it looks
// like an ordinary file, so ingesting it would cut a truncated master. Two signals
// say "still copying": the file grew since we last looked, or it was written to
// moments ago. mtime alone is enough on a single observation, which matters
// because the UI may only ask once.
const SETTLE_SECONDS = 4;

/** path -> { size, at } from the previous observation. */
const lastSeen = new Map();

function copyProgress(filePath, st) {
  const now = Date.now();
  const prev = lastSeen.get(filePath);
  lastSeen.set(filePath, { size: st.size, at: now });

  const grew = prev != null && st.size !== prev.size;
  const touchedRecently = now - st.mtimeMs < SETTLE_SECONDS * 1000;
  return {
    copying: grew || touchedRecently,
    // Only meaningful while it is growing; the UI uses it to show movement.
    grewBy: prev ? Math.max(0, st.size - prev.size) : 0,
  };
}

function readJson(p) {
  try {
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf-8")) : null;
  } catch {
    return null;
  }
}

function sizeOf(p) {
  try {
    return statSync(p).size;
  } catch {
    return 0;
  }
}

function listDir(p) {
  try {
    return existsSync(p) ? readdirSync(p) : [];
  } catch {
    return [];
  }
}

/**
 * UUIDv7, the same shape `new_id` mints in the stages: time-ordered, so a
 * directory listing sorts chronologically for free, and unique without asking
 * anyone. Used by the server for clips a user uploads by hand.
 */
export function newId() {
  const bytes = randomBytes(16);
  const ms = BigInt(Date.now());
  // 48-bit big-endian unix milliseconds across bytes 0..5.
  for (let i = 5; i >= 0; i--) {
    bytes[i] = Number((ms >> BigInt((5 - i) * 8)) & 0xffn);
  }
  bytes[6] = 0x70 | (bytes[6] & 0x0f); // version 7
  bytes[8] = 0x80 | (bytes[8] & 0x3f); // RFC 4122 variant
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The dir for a source, in either place it can be: still staging in `library/`,
 * or already promoted to `clips/` after a successful ingest. Matched by its
 * original file name (how the drop dir and the CLI address it) or by its id
 * (how every URL and run arg does). A dir with no source.json is the pre-UUID
 * layout, named by the file name, and still resolves so nothing breaks before
 * the migration runs. Null when the source is in neither place.
 */
export function sourceDirFor(key, roots = [LIBRARY_DIR, CLIPS_DIR]) {
  if (!key) return null;
  const k = path.basename(String(key));
  for (const root of roots) {
    for (const d of listDir(root)) {
      const dir = path.join(root, d);
      try {
        if (!statSync(dir).isDirectory()) continue;
      } catch {
        continue;
      }
      const meta = readJson(path.join(dir, "source.json"));
      if (meta?.originalName && path.parse(meta.originalName).name === k) return dir;
      if (d === k) return dir;
    }
  }
  return null;
}

/**
 * Pairs waiting in the drop dir. A DJI source is two files — the master and its
 * .LRF proxy — but a lone master is ingestable too: the proxy is transcoded from
 * it instead. `ready` is what makes the button pressable.
 */
function describePair(dir, master, files) {
  const id = master.replace(/\.[^.]+$/, "");
  const sidecar = files.find((f) => f.toLowerCase() === `${id}.lrf`.toLowerCase());
  const masterPath = path.join(dir, master);
  const st = statSync(masterPath);

  const masterProgress = copyProgress(masterPath, st);
  // The sidecar is checked too: the pair is only safe when both have landed, and
  // a file manager copying two files often finishes the small one first.
  const sidecarProgress = sidecar
    ? copyProgress(path.join(dir, sidecar), statSync(path.join(dir, sidecar)))
    : { copying: false, grewBy: 0 };

  const copying = masterProgress.copying || sidecarProgress.copying;

  return {
    id,
    master,
    masterSize: st.size,
    sidecar: sidecar ?? null,
    sidecarSize: sidecar ? sizeOf(path.join(dir, sidecar)) : 0,
    copying,
    grewBy: masterProgress.grewBy + sidecarProgress.grewBy,
    // A file still landing is the only blocker: ingesting it would cut a
    // truncated master. A missing .LRF only makes the run slower, not invalid.
    ready: !copying,
    // Which dir it is sitting in, so the UI can say whether it still needs staging.
    location: dir === INGESTION_DIR ? "pasted" : "staged",
    modifiedAt: st.mtime.toISOString(),
    // Only a finished source counts; a run in progress sits in staging/.
    alreadyIngested: sourceDirFor(id, [CLIPS_DIR]) != null,
  };
}

/** Fresh copy-state for one pair, for the server-side guard before a run. */
export function pairState(id) {
  return listInbox().find((p) => p.id === path.basename(id)) ?? null;
}

/**
 * Pairs waiting to be ingested. Reads the paste dir and, when that is a separate
 * location, also `input/` — a pair staged by a run that then failed is still
 * waiting, and it would otherwise vanish from the UI.
 */
export function listInbox() {
  const seen = new Set();
  const pairs = [];

  for (const dir of STAGING_IS_INPUT ? [INPUT_DIR] : [INGESTION_DIR, INPUT_DIR]) {
    const files = listDir(dir);
    for (const master of files.filter((f) => MASTER_RE.test(f))) {
      const id = master.replace(/\.[^.]+$/, "");
      if (seen.has(id)) continue;
      seen.add(id);
      pairs.push(describePair(dir, master, files));
    }
  }

  return pairs.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

/** The master file of a pair from listInbox. */
export function inboxMaster(pair) {
  return path.join(pair.location === "pasted" ? INGESTION_DIR : INPUT_DIR, pair.master);
}

function moveInto(from, to) {
  try {
    renameSync(from, to);
  } catch (err) {
    // The paste dir can be a different volume (a card reader, a share), where
    // rename fails with EXDEV. Copy then unlink, and only unlink once the copy
    // is on disk, so a failure never loses the original.
    if (err.code !== "EXDEV") throw err;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

/**
 * Move a pasted pair into `input/` so the stage can find it where its contract
 * says it will be. No-op when the paste dir already is `input/`.
 * Returns the files moved.
 */
export function stageForIngest(id) {
  if (STAGING_IS_INPUT) return [];

  const base = path.basename(id);
  const files = listDir(INGESTION_DIR).filter(
    (f) => f.replace(/\.[^.]+$/, "") === base
  );
  if (!files.length) return [];

  if (!existsSync(INPUT_DIR)) mkdirSync(INPUT_DIR, { recursive: true });

  const moved = [];
  for (const f of files) {
    moveInto(path.join(INGESTION_DIR, f), path.join(INPUT_DIR, f));
    moved.push(f);
  }
  return moved;
}

export function describeSource(id) {
  const dir = sourceDirFor(id) ?? path.join(LIBRARY_DIR, path.basename(String(id)));
  const meta = readJson(path.join(dir, "source.json"));
  const artifacts = Object.fromEntries(
    ARTIFACTS.map((a) => [a, existsSync(path.join(dir, a))])
  );
  const segments = readJson(path.join(dir, "segments.json"));
  const speech = readJson(path.join(dir, "speech.json"));
  const clipType = readJson(path.join(dir, "clip-type.json"));

  return {
    id,
    // The original file name, kept beside the id so the UI can show both. A
    // pre-UUID source has no marker, so it falls back to the id it was named by.
    name: meta?.originalName ?? null,
    ingested: ARTIFACTS.every((a) => artifacts[a]),
    hasLargeTranscript: existsSync(path.join(dir, "transcript.large.json")),
    artifacts,
    duration: segments?.source_duration ?? null,
    keptDuration: segments?.kept_duration ?? null,
    segments: segments?.segments?.length ?? 0,
    // null when detect-speech has not run yet, so the UI can offer it.
    speech: speech ? { verdict: speech.verdict, left: speech.left, right: speech.right } : null,
    // What kind of clip ingest decided this is, and why: it chose how much was
    // transcribed. Null for a clip ingested before the decision existed.
    clipType: clipType
      ? { type: clipType.type, transcribe: clipType.transcribe, reasons: clipType.reasons ?? [], signals: clipType.signals ?? {}, decidedAt: clipType.decidedAt ?? null }
      : null,
    // "full" | "speech-only" | "none"; a transcript from before the decision is
    // full. Read off the decision, not the transcript, which can be megabytes.
    transcriptScope: artifacts["transcript.base.json"] ? clipType?.transcribe ?? "full" : null,
    indexed: existsSync(path.join(dir, "highlights.json")),
    ingestedAt: existsSync(dir) ? statSync(dir).mtime.toISOString() : null,
  };
}

export function listSources() {
  return listDir(LIBRARY_DIR)
    .filter((d) => {
      try {
        return statSync(path.join(LIBRARY_DIR, d)).isDirectory();
      } catch {
        return false;
      }
    })
    .map(describeSource)
    .sort((a, b) => (b.ingestedAt ?? "").localeCompare(a.ingestedAt ?? ""));
}

/**
 * Failed ingests. A failure moves the pair into `quarantine/<stem>/` and writes
 * `failure.json` there, so each failure is self-contained: the `.MP4`, its `.LRF`,
 * and the reason the stage gave up. One dir per source, named by the file stem
 * because a failed ingest has no library id worth finding it by.
 *
 * Read-only. Retrying is `restoreFromQuarantine` plus a fresh run.
 */
export function listQuarantine() {
  const items = [];

  for (const entry of listDir(QUARANTINE_DIR)) {
    const dir = path.join(QUARANTINE_DIR, entry);
    let st;
    try {
      st = statSync(dir);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;

    const files = listDir(dir).filter((f) => f !== "failure.json" && !f.startsWith("."));
    const meta = readJson(path.join(dir, "failure.json"));
    const master = files.find((f) => MASTER_RE.test(f)) ?? null;
    const sidecar = files.find((f) => /\.lrf$/i.test(f)) ?? null;

    let modifiedAt = st.mtime.toISOString();
    let totalSize = 0;
    for (const f of files) {
      const size = sizeOf(path.join(dir, f));
      totalSize += size;
      try {
        const at = statSync(path.join(dir, f)).mtime.toISOString();
        if (at > modifiedAt) modifiedAt = at;
      } catch {
        /* raced away; the dir listing is what matters */
      }
    }

    items.push({
      id: entry,
      originalName: meta?.originalName ?? master,
      sidecarName: meta?.sidecarName ?? sidecar,
      master,
      masterSize: master ? sizeOf(path.join(dir, master)) : 0,
      sidecar,
      sidecarSize: sidecar ? sizeOf(path.join(dir, sidecar)) : 0,
      files,
      totalSize,
      reason: meta?.reason ?? null,
      exitCode: meta?.exitCode ?? null,
      failedAt: meta?.failedAt ?? modifiedAt,
      modifiedAt,
    });
  }

  return items.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

/**
 * Put a failed source back in `input/` so it can be ingested again — the retry
 * the UI offers. The quarantine dir goes away with it; a failure that recurs
 * writes a fresh one. Returns the files moved, or null when the dir is not there.
 */
export function restoreFromQuarantine(id) {
  const dir = path.join(QUARANTINE_DIR, path.basename(String(id)));
  try {
    if (!statSync(dir).isDirectory()) return null;
  } catch {
    return null;
  }

  const files = listDir(dir).filter((f) => f !== "failure.json" && !f.startsWith("."));
  if (!existsSync(INPUT_DIR)) mkdirSync(INPUT_DIR, { recursive: true });
  for (const f of files) moveInto(path.join(dir, f), path.join(INPUT_DIR, f));
  rmSync(dir, { recursive: true, force: true });
  return files;
}

/**
 * Delete a derived artifact so its stage regenerates it on the next run. Every
 * stage short-circuits when its output already exists, so this is how a re-run
 * is asked for — the same "delete it and re-run" the README documents.
 * Refuses anything that is not cheaply re-derivable from the library.
 */
const REGENERABLE = new Set([
  "speech.json",
  // The clip-type decision and the moment index (stages/classify.sh), all read
  // from the proxy and the 16 kHz audio.
  "vad.json",
  "motion.json",
  "clip-type.json",
  "highlights.json",
  "peaks.json",
  "segments.json",
  // Both whisper passes are re-derivable from audio.16k.wav, which is what makes
  // re-transcribing an ingested source a delete-and-re-run rather than a
  // re-ingest: the master and the originals stay untouched.
  "transcript.base.json",
  "transcript.large.json",
]);

export function clearArtifact(id, file) {
  if (!REGENERABLE.has(file)) throw new Error(`not regenerable: ${file}`);
  const p = sourceArtifactPath(id, file);
  if (existsSync(p)) {
    unlinkSync(p);
    return true;
  }
  return false;
}

export function sourceArtifactPath(id, file) {
  const dir = sourceDirFor(id) ?? path.join(LIBRARY_DIR, path.basename(String(id)));
  return path.join(dir, path.basename(file));
}

export function mediaAvailable() {
  return existsSync(MEDIA_ROOT);
}
