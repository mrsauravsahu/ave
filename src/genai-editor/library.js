// The clip library as the planner sees it.
//
// The planner used to cut only what a project already had in its `public/` dir.
// This adds the whole pool as candidate footage: every `clips/<uuid>/master.<ext>`
// ave holds, addressed by the name the clip arrived under, so an ask can draw on
// the whole library and not only on what has been imported into the project.
//
// Read through the server's own clip helpers, so a library clip means exactly what
// it means in the UI: a dir named by a uuid, holding `master.<ext>` and a
// `source.json`. The media is always COPIED, never moved: asking for an edit must
// not consume footage from the library.
//
// Only `master.srt` is read as text. The transcribe action writes it against the
// clip's own media, so its times are the clip's times. The ingest artifacts
// (`transcript.*.json`) are on the original, uncut timeline, which no longer lines
// up with the trimmed `master.mp4`, so they are deliberately not used here.

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { VIDEO_RE, listClipDirs, masterOf, readSourceMeta, saveNameFor } from "../server/lib/clip-edits.js";
import { updateAve } from "../server/lib/ave-project.js";
import { probeDuration, projectDir } from "./projects.js";

/** How much of a clip's transcript is worth handing a model as a topic hint. */
const TEXT_MAX = 600;

/** Plain text of a clip's SRT sidecar, or null. Its times are the clip's own. */
function srtText(dir) {
  const srt = path.join(dir, "master.srt");
  if (!existsSync(srt)) return null;
  let raw;
  try {
    raw = readFileSync(srt, "utf-8");
  } catch {
    return null;
  }
  const text = raw
    .replace(/\r/g, "")
    .replace(/^\d+\s*$/gm, "") // cue numbers
    .replace(/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->.*$/gm, "") // timecodes
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX)}...` : text;
}

/**
 * Every clip in the library, newest first, minus the names in `exclude` (the
 * project's own files) and minus any name another clip already claimed, so a clip
 * the model names always resolves back to exactly one file. `max` bounds what the
 * model is asked to read; the newest clips win.
 */
export async function listLibraryClips({ exclude = [], max = 200 } = {}) {
  const taken = new Set(exclude.map((f) => String(f).toLowerCase()));
  const byName = new Map();
  // listClipDirs() is ascending by uuid v7, so its tail is the newest footage.
  for (const dir of listClipDirs().reverse()) {
    // masterOf() is the media's full path. Only video can be cut into an edit, so
    // an audio-only clip is not offered as footage.
    const file = masterOf(dir);
    if (!file || !VIDEO_RE.test(file)) continue;
    const meta = readSourceMeta(dir);
    const name = meta?.originalName
      ? saveNameFor(dir)
      : `${path.basename(dir)}${path.extname(file)}`;
    const key = name.toLowerCase();
    if (taken.has(key) || byName.has(key)) continue;
    byName.set(name, {
      id: path.basename(dir),
      dir,
      file,
      name,
      duration: await probeDuration(file),
      text: srtText(dir),
    });
    if (byName.size >= max) break;
  }
  return [...byName.values()];
}

/**
 * The library section of the planner's message. Empty when there is no library, so
 * a run with the library off reads exactly as it did before.
 */
export function libraryBlock(clips) {
  if (!clips.length) return [];
  const lines = [
    `Library clips (${clips.length}) — extra footage you may also use.`,
    "These are NOT in the project: each one you name is copied in for you. Each is",
    "a whole shot, so pick the stretch that fits (or take it whole).",
  ];
  for (const c of clips) {
    lines.push(`- ${c.name} (${c.duration == null ? "duration unknown" : `${c.duration}s`})`);
    if (c.text) lines.push(`  transcript: ${c.text}`);
  }
  return lines;
}

/** A name that does not already exist in `dir`, by suffixing -2, -3, ... */
function uniqueName(dir, fileName) {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, -ext.length || undefined);
  let candidate = fileName;
  let n = 2;
  while (existsSync(path.join(dir, candidate))) candidate = `${stem}-${n++}${ext}`;
  return candidate;
}

/**
 * Copy one library clip's media into the project's public/ dir, along with its
 * SRT sidecar when it has one. Returns the filename the project now holds.
 */
export function copyIntoProject(project, clip) {
  const pub = path.join(projectDir(project), "public");
  // A project that was made a moment ago may not have run its template stage
  // yet, so public/ can be missing. A copy-in must not depend on that.
  mkdirSync(pub, { recursive: true });
  const dest = uniqueName(pub, clip.name);
  copyFileSync(clip.file, path.join(pub, dest));
  const srt = path.join(clip.dir, "master.srt");
  if (existsSync(srt)) {
    try {
      copyFileSync(srt, path.join(pub, `${dest.replace(/\.[^.]+$/, "")}.srt`));
    } catch {
      /* the transcript is a bonus; the footage is what matters */
    }
  }
  return dest;
}

/** Record the files a project gained, so the UI orders them like a manual import. */
function registerInputs(project, filenames) {
  if (!filenames.length) return;
  try {
    updateAve(project, (ave) => {
      const order = Array.isArray(ave.inputOrder) ? ave.inputOrder : [];
      for (const f of filenames) if (!order.includes(f)) order.push(f);
      ave.inputOrder = order;
      return ave;
    });
  } catch {
    /* the render discovers files by listing public/, so order is cosmetic */
  }
}

/**
 * Bring the library clips an edit chose into the project and point those clips at
 * the copies. One copy per library clip however many times it is cut, and the pool
 * keeps its own footage.
 */
export function bringInLibraryClips(project, clips, byName) {
  const renamed = new Map();
  const added = [];
  for (const c of clips) {
    const clip = byName.get(String(c.source).toLowerCase());
    if (!clip) continue;
    let dest = renamed.get(clip.name);
    if (!dest) {
      dest = copyIntoProject(project, clip);
      renamed.set(clip.name, dest);
      added.push(dest);
    }
    c.source = dest;
  }
  registerInputs(project, added);
  return { added, renamed };
}
