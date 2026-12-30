// Reads the pieces of an ave project the editor needs: the source videos and
// their durations, the current timeline, and any subtitle sidecars.
//
// It reads the project directory directly rather than through the API because
// the API does not expose durations, and ffprobe is the only thing that knows
// them. Timeline and settings come from ave.json through the same reader the
// server uses (src/server/lib/ave-project.js), so an old project is folded in the
// same way here as it is there. Writes go back through the API (see ave.js) so
// the server stays the single validator.

import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { readAve, timelineOf } from "../server/lib/ave-project.js";
import { ASPECTS } from "../server/lib/aspects.js";

const execFileP = promisify(execFile);
const VIDEO = /\.(mp4|mov|avi|mkv|webm)$/i;
const durationCache = new Map();

export function projectsRoot() {
  return process.env.AVE_PROJECTS_DIR || path.resolve(import.meta.dirname, "..", "..", "projects");
}

export function projectDir(name) {
  return path.join(projectsRoot(), name);
}

export function listProjects() {
  try {
    return readdirSync(projectsRoot(), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

export function listSources(project) {
  try {
    return readdirSync(path.join(projectDir(project), "public"))
      .filter((f) => VIDEO.test(f))
      .sort();
  } catch {
    return [];
  }
}

export async function probeDuration(file) {
  if (durationCache.has(file)) return durationCache.get(file);
  let seconds = null;
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      file,
    ]);
    const n = Number.parseFloat(stdout.trim());
    if (Number.isFinite(n) && n > 0) seconds = Math.round(n * 1000) / 1000;
  } catch {
    // Leave null; the model is told the duration is unknown and normalize()
    // falls back to clamping at zero only.
  }
  durationCache.set(file, seconds);
  return seconds;
}

export async function sourceDurations(project, sources) {
  const pub = path.join(projectDir(project), "public");
  const entries = await Promise.all(
    sources.map(async (s) => [s, await probeDuration(path.join(pub, s))]),
  );
  return Object.fromEntries(entries);
}

/**
 * The working timeline from ave.json: clips, overlays, audio, and whichever
 * optional keys (subtitlePos, defaultFont, selectedLut...) the editor saved.
 * Missing files and unreadable ones give the same empty timeline as before.
 */
export function readEditor(project) {
  try {
    return timelineOf(readAve(project));
  } catch {
    return { clips: [], textOverlays: [], audioClips: [] };
  }
}

/**
 * The project's clip ratio (ave.json settings.aspectRatio), or null when it has
 * not chosen one. Clips render into a band of this ratio, so the vision pass crops
 * its stills to match what will actually be on screen.
 */
export function readAspect(project) {
  try {
    const aspect = readAve(project)?.settings?.aspectRatio;
    return Object.hasOwn(ASPECTS, aspect) ? aspect : null;
  } catch {
    return null;
  }
}

export function readTranscript(project, video, { maxChars = 6000 } = {}) {
  const base = path.join(projectDir(project), "public", video.replace(/\.[^.]+$/, ""));
  for (const p of [`${base}.subtitle.srt`, `${base}.srt`]) {
    if (existsSync(p)) {
      const text = readFileSync(p, "utf-8").trim();
      if (!text) return null;
      return text.length > maxChars ? `${text.slice(0, maxChars)}\n... (truncated)` : text;
    }
  }
  return null;
}

/**
 * Where a source's subtitles live, or null. The order is the one the server's
 * `GET /srt/:video` already uses: the sidecar written by a transcription pass
 * first, then a plain `.srt` beside the video.
 */
const toSeconds = (stamp) => {
  const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(stamp);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
};

/** Every cue's start, end and text, in file order. */
function cueTimes(srt) {
  const cues = [];
  for (const block of srt.trim().split(/\n\s*\n/)) {
    const lines = block.trim().split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    const text = lines.slice(i + 1).filter((l) => !/^\d+$/.test(l.trim())).join(" ").trim();
    if (!text) continue;
    cues.push({ start: toSeconds(a), end: toSeconds(b), text });
  }
  return cues;
}

export function transcriptPath(project, video) {
  const base = path.join(projectDir(project), "public", video.replace(/\.[^.]+$/, ""));
  for (const p of [`${base}.subtitle.srt`, `${base}.srt`]) {
    if (existsSync(p)) return p;
  }
  return null;
}

/**
 * Whether a source has subtitles, and enough about them to answer a question
 * without reading the whole file: the cue count, the span they cover and the
 * first cue. `state` separates "nothing was ever transcribed" (`none`) from
 * "it was, and nobody spoke" (`empty`), which a bare null could not say.
 */
export function subtitleState(project, video) {
  const file = transcriptPath(project, video);
  if (!file) return { source: video, state: "none", file: null, cues: 0 };
  // Counted here rather than through clean.js's parseSrt: clean.js imports this
  // module, and a cycle for one cue count is not worth it.
  const cues = cueTimes(readFileSync(file, "utf-8"));
  if (!cues.length) return { source: video, state: "empty", file: path.basename(file), cues: 0 };
  return {
    source: video,
    state: "ready",
    file: path.basename(file),
    cues: cues.length,
    start: cues[0].start,
    end: cues[cues.length - 1].end,
    first: cues[0].text,
  };
}

/**
 * Read the __ingestion source.json for a public video, if one exists.
 * Direct uploads now write publicName + originalName; older projects may only
 * have originalName equal to the public filename.
 */
export function readSourceMeta(project, video) {
  const ingestion = path.join(projectDir(project), "__ingestion");
  try {
    for (const dir of readdirSync(ingestion, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const p = path.join(ingestion, dir.name, "source.json");
      if (!existsSync(p)) continue;
      const meta = JSON.parse(readFileSync(p, "utf-8"));
      if (meta?.publicName === video || meta?.originalName === video) {
        return meta;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * A source's original filename, either from the new source.json map or from
 * ave.json's sourceNames. Falls back to the public filename.
 */
export function originalName(project, video) {
  try {
    const ave = JSON.parse(readFileSync(path.join(projectDir(project), "ave.json"), "utf-8"));
    if (ave?.sourceNames?.[video]) return ave.sourceNames[video];
  } catch {
    // ignore
  }
  const meta = readSourceMeta(project, video);
  return meta?.originalName || meta?.publicName || video;
}
