// Reads the footage with the vision model and returns a scene index: what is on
// screen, and when, per source.
//
// This is the half of the story pipeline that looks at pixels. The planner
// (genai-editor.js) only ever sees this text — it picks cut points from
// timestamps the vision pass actually saw, never from a guess about what a
// filename might contain.
//
// Frames go up in batches because a single request carrying 95 seconds of
// stills overflows the model's context; the default num_ctx is small, so it is
// raised explicitly for these calls.

import { chat, progress } from "./backend.js";
import { extractFrames } from "./frames.js";
import { listSources, projectDir, sourceDurations } from "./projects.js";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Tags the planner can cut against. Anything else is folded into "other". */
export const TAGS = ["gloves", "ride", "coffee", "food", "scenery", "people", "other"];

const SCENES_SCHEMA = {
  type: "object",
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          t: { type: "number" },
          tag: { type: "string" },
          desc: { type: "string" },
        },
        required: ["t", "tag", "desc"],
      },
    },
    summary: { type: "string" },
  },
  required: ["scenes", "summary"],
};

const SYSTEM = `You are watching still frames sampled from one video, in order.

For every frame, say what is happening in one short phrase, then tag it with
exactly one of: ${TAGS.join(", ")}.

- gloves: hands putting on, wearing, or taking off gloves
- ride: motion — riding, driving, traffic, a road, action on the move
- coffee: a cup, a cafe, drinking or making coffee
- food: eating, a plate, a meal (but not coffee)
- scenery: a landscape, sky, or view with no one in it
- people: a person is the subject but none of the above fits
- other: none of the above

Return {"scenes":[{"t":<seconds>,"tag":"...","desc":"..."}],"summary":"..."}.
Use the frame timestamps exactly as given, and return one entry per frame, in
order. "summary" is one sentence on what this whole clip contains.`;

/** Nearest sampled timestamp to what the model echoed back. */
function snap(t, times) {
  if (!Number.isFinite(t)) return null;
  let best = null;
  for (const candidate of times) {
    if (best == null || Math.abs(candidate - t) < Math.abs(best - t)) best = candidate;
  }
  return best;
}

/** One batch of frames, labelled. Exported for the reel planner, which reads
 * frames at chosen moments rather than every few seconds. */
export async function labelChunk({ model, source, chunk, signal, label }) {
  const times = chunk.map((f) => f.t);
  const raw = await chat({
    model,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `Source: ${source}\nFrame timestamps, in order: ${times.map((t) => `${t}s`).join(", ")}`,
        images: chunk.map((f) => f.b64),
      },
    ],
    schema: SCENES_SCHEMA,
    temperature: 0.1,
    numCtx: 32768,
    signal,
    label,
  });

  const scenes = [];
  for (const s of Array.isArray(raw?.scenes) ? raw.scenes : []) {
    const t = snap(Number(s?.t), times);
    if (t == null) continue;
    scenes.push({
      t,
      tag: TAGS.includes(String(s?.tag)) ? String(s.tag) : "other",
      desc: typeof s?.desc === "string" ? s.desc.slice(0, 140) : "",
    });
  }
  return { scenes, summary: typeof raw?.summary === "string" ? raw.summary : "" };
}

/**
 * Scene index for one source: sampled frames, labelled in batches. `saved` is
 * what an earlier run finished, and `onBatch` hands over the same shape after
 * every batch, so a run that dies only repeats the batch it was on.
 */
export async function indexSource({ model, project, source, duration, interval = 4, max = 40, batch = 12, signal, aspect = null, saved = null, onBatch = () => {} }) {
  const file = path.join(projectDir(project), "public", source);
  const { frames, cleanup } = await extractFrames(file, { duration, interval, max, aspect });
  try {
    if (!frames.length) return { source, duration, scenes: [], summary: "" };
    const scenes = [...(saved?.scenes ?? [])];
    const summaries = [...(saved?.summaries ?? [])];
    const total = Math.ceil(frames.length / batch);
    for (let i = saved?.next ?? 0; i < frames.length; i += batch) {
      const { scenes: found, summary } = await labelChunk({
        model,
        source,
        chunk: frames.slice(i, i + batch),
        signal,
        label: `Reading ${source}, batch ${i / batch + 1} of ${total}`,
      });
      scenes.push(...found);
      if (summary) summaries.push(summary);
      onBatch({ scenes, summaries, next: i + batch });
    }
    return { source, duration, scenes, summary: summaries.join(" ") };
  } finally {
    cleanup();
  }
}

/** Every source in the project, indexed.
 *
 * The vision pass is minutes long, so the result is cached in the project's
 * .ave/ directory and reused until the sources, the model, or the sampling
 * interval change. GENAI_INDEX=refresh forces a re-index; an edit can be
 * re-planned in seconds against the same index.
 *
 * Until it finishes, the pass keeps its progress in scene-index.partial.json
 * after every batch, so running it again carries on from there.
 */
export async function buildSceneIndex(project, { model, interval = 4, max = 40, batch = 12, signal, refresh = process.env.GENAI_INDEX === "refresh", aspect = null } = {}) {
  const sources = listSources(project);
  if (!sources.length) throw new Error(`no source videos in project "${project}"`);
  const durations = await sourceDurations(project, sources);

  const cacheFile = path.join(projectDir(project), ".ave", "scene-index.json");
  // The framing is part of the key: the vision model judges the cropped shot,
  // so changing the project's ratio means re-reading the footage.
  const key = { model, interval, aspect, sources: sources.map((s) => `${s}:${durations[s]}`) };
  if (!refresh) {
    try {
      const cached = JSON.parse(readFileSync(cacheFile, "utf-8"));
      if (JSON.stringify(cached.key) === JSON.stringify(key) && Array.isArray(cached.index)) return cached.index;
    } catch {
      // no cache, or an unreadable one — fall through and index again
    }
  }

  // Everything a saved batch depends on, apart from its source. Sources are held
  // per file, so adding one to the project keeps the others' progress.
  const partialFile = path.join(path.dirname(cacheFile), "scene-index.partial.json");
  const settings = { model, interval, aspect, max, batch };
  let partial = { settings, sources: {} };
  if (!refresh) {
    try {
      const saved = JSON.parse(readFileSync(partialFile, "utf-8"));
      if (JSON.stringify(saved.settings) === JSON.stringify(settings) && saved.sources) partial = saved;
    } catch {
      // nothing saved, or an unreadable file — start from the first batch
    }
  }
  const savePartial = () => {
    try {
      mkdirSync(path.dirname(partialFile), { recursive: true });
      writeFileSync(`${partialFile}.tmp`, JSON.stringify(partial) + "\n", "utf-8");
      renameSync(`${partialFile}.tmp`, partialFile);
    } catch {
      // progress that cannot be saved is not a reason to fail the edit
    }
  };

  const index = [];
  for (const source of sources) {
    const id = `${source}:${durations[source]}`;
    const saved = partial.sources[id];
    if (saved?.entry) {
      progress(`Already read ${source}`);
      index.push(saved.entry);
      continue;
    }
    const entry = await indexSource({
      model,
      project,
      source,
      duration: durations[source],
      interval,
      max,
      batch,
      signal,
      aspect,
      saved,
      onBatch: (state) => {
        partial.sources[id] = state;
        savePartial();
      },
    });
    partial.sources[id] = { entry };
    savePartial();
    index.push(entry);
  }

  try {
    mkdirSync(path.dirname(cacheFile), { recursive: true });
    writeFileSync(cacheFile, JSON.stringify({ key, index }, null, 2) + "\n", "utf-8");
    rmSync(partialFile, { force: true });
  } catch {
    // a cache that cannot be written is not a reason to fail the edit
  }
  return index;
}

/** The scene index as the planner reads it: compact, timestamped, one line per scene. */
export function sceneBlock(index) {
  const lines = ["Scenes found in the footage:"];
  for (const entry of index) {
    lines.push(`- ${entry.source} (${entry.duration ?? "?"}s): ${entry.summary || "(no summary)"}`);
    for (const s of entry.scenes) {
      lines.push(`    ${s.t}s  ${s.tag.padEnd(8)} ${s.desc}`);
    }
  }
  return lines;
}
