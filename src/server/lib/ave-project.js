// ave.json is a project's whole state file.
//
// A project used to keep its state in six places: ave.json (the aspect ratio,
// renderer preference, published flag, sticky import source), config.json
// (inputOrder, plus the generated videos/composition/captions), editor.json
// (the working timeline), clips.json (a derived summary nobody read back) and
// .ave/edit-<epoch>.json (the saved Edits). Every one of those is folded in
// here on first read and archived under .ave/legacy/, so readers can treat
// ave.json as the only source and an old project still opens.
//
// Left alone: logs/render-*.txt (logs, read by /renders/:id/log), config.mlt,
// vertical-4k.profile, editor-subtitles.srt (build outputs the renderer writes)
// and .ave/scene-index.json + .ave/retimed/ (caches).

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "fs";
import path from "path";

// Resolved here rather than imported from lib/pipeline.js: pipeline reads ave.json
// for the render list, and an import cycle buys nothing for these four lines.
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const DEFAULT_PROJECTS_DIR = path.join(REPO_ROOT, "projects");

// The genai service (src/genai-editor) points at a projects directory of
// its own with AVE_PROJECTS_DIR. Read it per call, the way that service does,
// so both agree on where a project lives.
function projectsDir() {
  return process.env.AVE_PROJECTS_DIR ? path.resolve(process.env.AVE_PROJECTS_DIR) : DEFAULT_PROJECTS_DIR;
}

/**
 * The working timeline: the flat keys that sit beside `clips` in ave.json.
 * `frame`, `name` and `prompt` are not part of it — frame is supplied by the
 * server on read, and name/prompt belong to an edit entry, not the timeline.
 */
export const TIMELINE_KEYS = [
  "clips",
  "textOverlays",
  "audioClips",
  "showSubtitles",
  "subtitlePos",
  "subtitleShadow",
  "subtitleBackground",
  "subtitleOutline",
  "videoVolume",
  "selectedLut",
  "defaultFont",
  "defaultFontWeight",
  "defaultFontItalic",
  "captionMode",
  "captionStyle",
  "shapes",
  "hiddenTracks",
  "layerNames",
  "renderIn",
  "renderOut",
];

const ARRAY_KEYS = ["inputOrder", "clips", "textOverlays", "audioClips", "renders", "edits"];
const SETTINGS_KEYS = ["aspectRatio", "renderer", "published", "source", "textPresets"];
const EDIT_FILE_RE = /^edit-(\d+)\.json$/;

export function projectPath(name) {
  return path.join(projectsDir(), name);
}

const MUSIC_RE = /\.(m4a|mp3|wav|aac|ogg|flac)$/i;
const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i;
const stemOf = (f) => f.replace(/\.[^.]+$/, "");

/**
 * Music in a project's public/, as paths from the project dir ("public/x.m4a"),
 * which is how ave.json's `backgroundMusic` names one. A `<video>.wav` is the
 * subtitle step's speech extract, not music, so it is left out.
 */
export function musicFiles(name) {
  let files;
  try {
    files = readdirSync(path.join(projectPath(name), "public"));
  } catch {
    return [];
  }
  const videoStems = new Set(files.filter((f) => VIDEO_RE.test(f)).map(stemOf));
  return files
    .filter((f) => MUSIC_RE.test(f) && !(/\.wav$/i.test(f) && videoStems.has(stemOf(f))))
    .map((f) => `public/${f}`);
}

/** ave.json's `backgroundMusic` when it names music that is there, else null. */
export function backgroundMusicOf(name, ave) {
  const music = ave?.backgroundMusic;
  return typeof music === "string" && musicFiles(name).includes(music) ? music : null;
}

export function avePath(name) {
  return path.join(projectPath(name), "ave.json");
}

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, "utf-8"));
  } catch {
    return null;
  }
}

/** True only when the value is a JSON object (not null, not an array). */
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Guarantee the keys every reader assumes exist, without touching values that
 * are already there. `dirty` says whether this changed the file's contents, so
 * an up-to-date ave.json is never rewritten.
 */
function normalise(raw) {
  const usable = isObject(raw);
  const ave = usable ? raw : {};
  let dirty = !usable;
  if (!isObject(ave.settings)) {
    ave.settings = {};
    dirty = true;
  }
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(ave[key])) {
      ave[key] = [];
      dirty = true;
    }
  }
  return { ave, dirty };
}

export function listEditFiles(projDir) {
  try {
    return readdirSync(path.join(projDir, ".ave")).filter((f) => EDIT_FILE_RE.test(f));
  } catch {
    return [];
  }
}

/**
 * Fold the pre-consolidation files into ave.json, in dependency order, and
 * report which files can be archived afterwards. Runs at most once per project,
 * because everything it consumes is archived as soon as ave.json holds it.
 */
function foldLegacy(ave, projDir) {
  const consumed = [];
  let folded = false;

  // 1. The pre-settings shape of ave.json itself.
  for (const key of SETTINGS_KEYS) {
    if (!Object.hasOwn(ave, key)) continue;
    ave.settings[key] = ave[key];
    delete ave[key];
    folded = true;
  }

  // 2. config.json -> inputOrder. The rest of it (videos, composition,
  //    captions) was what the config stage generated, and is now derived from
  //    inputOrder where the renderer needs it.
  const cfgPath = path.join(projDir, "config.json");
  if (existsSync(cfgPath)) {
    const cfg = readJson(cfgPath);
    if (cfg && Array.isArray(cfg.inputOrder) && ave.inputOrder.length === 0) {
      ave.inputOrder = cfg.inputOrder;
    }
    consumed.push(cfgPath);
    folded = true;
  }

  // 3. editor.json -> the working timeline.
  const edPath = path.join(projDir, "editor.json");
  if (existsSync(edPath)) {
    const ed = readJson(edPath);
    if (ed && ave.clips.length === 0) {
      for (const key of TIMELINE_KEYS) {
        if (ed[key] !== undefined) ave[key] = ed[key];
      }
    }
    consumed.push(edPath);
    folded = true;
  }

  // 4. clips.json: derived from the timeline and never read back. Nothing to
  //    carry over, but it should not survive alongside ave.json.
  const clipsPath = path.join(projDir, "clips.json");
  if (existsSync(clipsPath)) {
    consumed.push(clipsPath);
    folded = true;
  }

  // 5. .ave/edit-<epoch>.json -> ave.edits, newest first.
  const editFiles = listEditFiles(projDir);
  if (editFiles.length) {
    if (ave.edits.length === 0) {
      for (const file of editFiles) {
        const state = readJson(path.join(projDir, ".ave", file));
        if (!state) continue;
        const epoch = Number(EDIT_FILE_RE.exec(file)[1]);
        ave.edits.push({
          id: `edit-${epoch}`,
          epoch,
          name: state.name ?? null,
          prompt: state.prompt ?? null,
          state,
        });
      }
      ave.edits.sort((a, b) => b.epoch - a.epoch);
    }
    for (const file of editFiles) consumed.push(path.join(projDir, ".ave", file));
    folded = true;
  }

  return { folded, consumed };
}

/**
 * Park the folded files in .ave/legacy/ rather than deleting them: ave.json
 * already holds their contents by now, but a rollback stays possible and a
 * second read finds nothing left to fold.
 */
function archiveLegacy(projDir, consumed) {
  if (!consumed.length) return;
  const legacyDir = path.join(projDir, ".ave", "legacy");
  try {
    mkdirSync(legacyDir, { recursive: true });
    for (const from of consumed) {
      if (!existsSync(from)) continue;
      renameSync(from, path.join(legacyDir, path.basename(from)));
    }
  } catch {
    // Archiving is tidy-up, never a reason to fail a read: the data is safe in
    // ave.json either way, and a leftover file just means it is folded again.
  }
}

/** Read a project's ave.json, folding in any legacy files the first time. */
export function readAve(name) {
  const projDir = projectPath(name);
  if (!existsSync(projDir)) return normalise(null).ave;

  const p = avePath(name);
  const { ave, dirty } = normalise(existsSync(p) ? readJson(p) : null);
  const { folded, consumed } = foldLegacy(ave, projDir);

  if (dirty || folded) {
    writeAve(name, ave);
    archiveLegacy(projDir, consumed);
  }
  return ave;
}

/** Write ave.json atomically — both the server and the genai CLI write it. */
export function writeAve(name, ave) {
  const p = avePath(name);
  mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(ave, null, 2)}\n`, "utf-8");
  renameSync(tmp, p);
}

/** Read, mutate, write — one call so a concurrent writer waits on the whole update. */
export function updateAve(name, fn) {
  const ave = readAve(name);
  const next = fn(ave);
  writeAve(name, isObject(next) ? next : ave);
  return isObject(next) ? next : ave;
}

/** The working timeline, as stored (absent optional keys stay absent). */
export function timelineOf(ave) {
  const timeline = {
    clips: ave?.clips ?? [],
    textOverlays: ave?.textOverlays ?? [],
    audioClips: ave?.audioClips ?? [],
  };
  for (const key of TIMELINE_KEYS.slice(3)) {
    if (ave?.[key] !== undefined) timeline[key] = ave[key];
  }
  return timeline;
}

/**
 * Replace the working timeline with what the editor sent, leaving settings,
 * inputOrder, renders and edits alone. Keys the editor omits are dropped, the
 * way PUT /editor used to replace editor.json whole; `frame`, `name` and
 * `prompt` are not timeline keys and so never land here.
 */
export function writeTimeline(name, state) {
  return updateAve(name, (ave) => {
    for (const key of TIMELINE_KEYS) {
      if (state?.[key] === undefined) delete ave[key];
      else ave[key] = state[key];
    }
    return ave;
  });
}

/** `edit-1712345678901.json` (the URL the UI uses) <-> `edit-1712345678901`. */
export function editIdFromFilename(filename) {
  return typeof filename === "string" && /^edit-\d+\.json$/.test(filename)
    ? filename.slice(0, -".json".length)
    : null;
}

export function filenameFromEditId(id) {
  return typeof id === "string" && /^edit-\d+$/.test(id) ? `${id}.json` : null;
}

/**
 * Who made a project: "ai" (a ready-reel job or the chat agent) or "human"
 * (the New project form). Recorded as settings.origin when the project is made;
 * a project from before that is AI when a reel job left its request in it.
 */
export function projectOrigin(name, ave = readAve(name)) {
  const origin = ave?.settings?.origin;
  if (origin === "ai" || origin === "human") return origin;
  return existsSync(path.join(projectsDir(), name, ".ave", "reel-request.json")) ? "ai" : "human";
}
