import { statSync } from "node:fs";

// A render has two halves: baking the sources (ffmpeg, minutes on a 4K file,
// and the part pipeline.js's `running` map knows nothing about) and then melt.
// `preparing` is the first half. The project page and the project list read it
// through prepState, so a render that is still baking shows as one instead of
// an idle project that answers 409 "already running" to the next Render.

export const preparing = new Set();
const baking = new Map(); // project -> { kind, source, startedAt, part }

export function startBake(project, info) {
  baking.set(project, { ...info, startedAt: Date.now() });
}
export function endBake(project) {
  baking.delete(project);
}

/** null when the project is not preparing a render; else what it is baking now. */
export function prepState(project) {
  if (!preparing.has(project)) return null;
  const b = baking.get(project);
  let bytes = null;
  try { bytes = b ? statSync(b.part).size : null; } catch {}
  return { kind: b?.kind ?? null, source: b?.source ?? null, startedAt: b?.startedAt ?? null, bytes };
}
