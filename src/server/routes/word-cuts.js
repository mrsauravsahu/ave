import { Router } from "express";
import { existsSync } from "fs";
import path from "path";
import { projectPath } from "../lib/pipeline.js";
import { readAve, writeTimeline, timelineOf } from "../lib/ave-project.js";
import { parseSrt } from "../lib/srt.js";
import { wordsFromEntries, sentencesOf, planCuts, composeCuts } from "../lib/word-cuts.js";

const router = Router({ mergeParams: true });

/** A source's words, from the word-per-entry `<base>.subtitle.srt` beside it. */
function wordsOf(projDir, source) {
  const base = source.replace(/\.[^.]+$/, "");
  return wordsFromEntries(parseSrt(path.join(projDir, "public", `${base}.subtitle.srt`)));
}

// GET /api/projects/:name/words/:source — a source's words and sentences, with
// indexes, to choose cuts and picks from.
router.get("/words/:source", (req, res) => {
  const projDir = projectPath(req.params.name);
  if (!existsSync(projDir)) return res.status(404).json({ error: "Project not found" });
  const words = wordsOf(projDir, req.params.source);
  res.json({ words, sentences: sentencesOf(words) });
});

// POST /api/projects/:name/word-cuts — rough ranges or picked phrases -> clips
// that cut between words. Body:
//   { cuts: [ { source, inTime, outTime, snap?: "sentence"|"word" }
//           | { source, picks: [{ say, lead?, tail? } | { from, to }] } ],
//     dropFillers?, dropProfanity?, dropWords?, maxGap?, pad?, lead?, tail?,
//     apply?: "replace" | "append" }   // write the clips onto the main track
// A cut may override maxGap / pad / lead / tail for itself. A rough inTime
// before the first word keeps that footage as lead-in (action before the
// reaction). Clips play in the order given. Returns { clips, dropped, missing }.
router.post("/word-cuts", (req, res) => {
  const name = req.params.name;
  const projDir = projectPath(name);
  if (!existsSync(projDir)) return res.status(404).json({ error: "Project not found" });
  const { cuts, apply, ...opts } = req.body ?? {};
  if (!Array.isArray(cuts) || !cuts.length) return res.status(400).json({ error: "cuts is required" });

  const clips = [];
  const dropped = [];
  const missing = [];
  const words = {};
  for (const cut of cuts) {
    if (!cut?.source || !existsSync(path.join(projDir, "public", cut.source))) {
      return res.status(400).json({ error: `Source not found: ${cut?.source}` });
    }
    words[cut.source] ??= wordsOf(projDir, cut.source);
    if (!words[cut.source].length) return res.status(400).json({ error: `No word timings for ${cut.source} (run subtitles first)` });
    const { source, picks, ...own } = cut;
    const r = Array.isArray(picks)
      ? composeCuts(words[source], picks, { ...opts, ...own })
      : planCuts(words[source], { ...opts, ...own });
    clips.push(...r.clips.map((c) => ({ source: cut.source, ...c })));
    dropped.push(...r.dropped.map((d) => ({ source: cut.source, ...d })));
    missing.push(...(r.missing ?? []).map((say) => ({ source: cut.source, say })));
  }
  const stamp = Date.now();
  const editorClips = clips.map(({ text, ...c }, k) => ({ id: `clip-${stamp}-w${k}`, ...c }));

  if (apply === "replace" || apply === "append") {
    const timeline = timelineOf(readAve(name));
    const others = timeline.clips.filter((c) => (c.track ?? 0) !== 0);
    const main = apply === "append" ? timeline.clips.filter((c) => (c.track ?? 0) === 0) : [];
    writeTimeline(name, { ...timeline, clips: [...main, ...editorClips, ...others] });
  }
  res.json({ clips: editorClips.map((c, k) => ({ ...c, text: clips[k].text })), dropped, missing });
});

export default router;
