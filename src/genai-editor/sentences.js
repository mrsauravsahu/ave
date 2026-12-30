// Sentence-aware cuts: make the main-track clips start and end on whole words
// and whole sentences, drop false starts inside a clip, and report the joins a
// rule cannot judge so the agent (or a human) can read them.
//
// Works on word-level transcripts (one SRT entry per word, as AVE's subtitle
// stage writes them). Phrase-level SRTs still get word snapping per entry.

import { readFileSync } from "node:fs";
import { findSrt, parseSrt } from "./clean.js";

// Silence between words that counts as a sentence break. Only a real gap or
// punctuation counts: ASR also folds pauses into long words, but treating
// those as breaks landed cuts on phrase fragments ("terms of architecture").
const PAUSE = 0.5;
// How far a clip's end may run on to reach the end of its sentence. A sentence
// left unfinished feels cut off, so this is generous; a cut-out stumble is
// guarded separately (JOIN_GAP).
const MAX_EXTEND = 5;
// Breath around the first and last word. The transcript's word times run early:
// a word's end is where the model stopped hearing it, not where the voice
// dies away, so a cut exactly on it clips the last sound. The tail gets more
// (a trailing syllable fades, a start is sharp). Neither reaches into a neighbour.
const START_PAD = 0.08;
const END_PAD = 0.25;
// A restart: the same run of words said again within this window.
const RESTART_MIN_WORDS = 5;
const RESTART_WINDOW = 15;
const MIN_PIECE = 0.5;
// Two main clips from the same source this close together were joined on
// purpose (a retake or a stumble cut out between them), so the end facing the
// next clip only snaps to whole words: running on to the sentence end there
// would pull the cut-out words back in.
const JOIN_GAP = 6;

const round = (t) => Math.round(t * 1000) / 1000;
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, "");
const mid = (w) => (w.start + w.end) / 2;

/** Word list for a source: [{ start, end, text }], or [] without a transcript. */
export function loadWords(project, source) {
  const p = findSrt(project, source);
  if (!p) return [];
  try {
    return parseSrt(readFileSync(p, "utf-8"));
  } catch {
    return [];
  }
}

/** Whether a sentence may start at word k (k === words.length means "after the last"). */
export function isBoundary(words, k) {
  if (k <= 0 || k >= words.length) return true;
  const prev = words[k - 1];
  if (/[.?!]["')\]]?$/.test(prev.text)) return true;
  return words[k].start - prev.end >= PAUSE;
}

/**
 * Words grouped into spoken phrases at sentence boundaries (a pause or end
 * punctuation, as isBoundary), split again past maxSeconds. One line per phrase
 * instead of per word keeps a long talking-head transcript small enough to
 * hand a model whole. Phrase-level entries pass through as they are.
 */
export function phrases(words, { maxSeconds = 10 } = {}) {
  const out = [];
  let cur = null;
  words.forEach((w, k) => {
    if (cur && (isBoundary(words, k) || w.end - cur.start > maxSeconds)) {
      out.push(cur);
      cur = null;
    }
    if (!cur) cur = { start: w.start, end: w.end, text: w.text };
    else {
      cur.end = w.end;
      cur.text += ` ${w.text}`;
    }
  });
  if (cur) out.push(cur);
  return out;
}

/**
 * Phrase lines for a prompt, `[start - end] text`, cut at `budget` characters
 * with a note saying where, so a model never mistakes a partial transcript for
 * the whole recording.
 */
export function phraseLines(list, { budget = Infinity, indent = "" } = {}) {
  const lines = [];
  let used = 0;
  for (const p of list) {
    const line = `${indent}[${p.start.toFixed(2)}s - ${p.end.toFixed(2)}s] ${p.text}`;
    if (used + line.length > budget) {
      lines.push(`${indent}... (transcript continues past ${p.start.toFixed(1)}s; cut short to fit)`);
      break;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return lines;
}

const joined = (a, b) => Boolean(a && b && a.source === b.source && Math.abs(b.inTime - a.outTime) < JOIN_GAP);

/** Index range [i, j] of the words a clip keeps (word midpoint inside the clip). */
function wordRange(words, inTime, outTime) {
  let i = words.findIndex((w) => mid(w) >= inTime);
  if (i < 0) return null;
  let j = i - 1;
  while (j + 1 < words.length && mid(words[j + 1]) <= outTime) j++;
  return j >= i ? [i, j] : null;
}

/**
 * Put a clip's edges on whole words, and carry its end on to the end of the
 * sentence when that is close. The start is only ever snapped to a word: just
 * before a mid-sentence start there is usually a stumble the model cut out on
 * purpose ("and there is this third and then | there is this third PC"), and
 * reaching back for the sentence start puts it back. `lockOut` keeps the end
 * to word snapping too.
 */
export function snapToSentences(clip, words, { lockOut = false } = {}) {
  const range = wordRange(words, clip.inTime, clip.outTime);
  if (!range) return clip;
  let [i, j] = range;
  if (!lockOut && !isBoundary(words, j + 1)) {
    let b = j + 1;
    while (b < words.length && !isBoundary(words, b + 1) && words[b].end - words[j].end <= MAX_EXTEND) b++;
    if (b < words.length && isBoundary(words, b + 1) && words[b].end - words[j].end <= MAX_EXTEND) j = b;
  }
  const inTime = Math.max(words[i].start - START_PAD, i > 0 ? words[i - 1].end : 0, 0);
  const outTime = Math.min(words[j].end + END_PAD, j + 1 < words.length ? words[j + 1].start : Infinity);
  return { ...clip, inTime: round(Math.min(inTime, words[i].start)), outTime: round(Math.max(outTime, words[j].end)) };
}

/**
 * False starts inside [i, j]: a run of RESTART_MIN_WORDS+ words said again a
 * little later. Returns the word index ranges to drop, [from, to) — from the
 * first take up to where the retake starts.
 */
export function findRestarts(words, i, j) {
  const drops = [];
  for (let p = i; p <= j; p++) {
    for (let q = p + 1; q <= j && words[q].start - words[p].start <= RESTART_WINDOW; q++) {
      let k = 0;
      while (p + k < q && q + k <= j && norm(words[p + k].text) === norm(words[q + k].text)) k++;
      if (k >= RESTART_MIN_WORDS) {
        drops.push([p, q]);
        p = q - 1;
        break;
      }
    }
  }
  return drops;
}

/** Split a clip around its false starts. Returns one or more clips. */
export function dropRestarts(clip, words) {
  const range = wordRange(words, clip.inTime, clip.outTime);
  if (!range) return [clip];
  const drops = findRestarts(words, range[0], range[1]);
  if (!drops.length) return [clip];
  const pieces = [];
  let start = clip.inTime;
  for (const [from, to] of drops) {
    const end = from > 0 ? words[from - 1].end : words[from].start;
    if (end - start >= MIN_PIECE) pieces.push([start, end]);
    start = words[to].start;
  }
  if (clip.outTime - start >= MIN_PIECE) pieces.push([start, clip.outTime]);
  return pieces.map(([a, b], k) => ({
    ...clip,
    id: k ? `${clip.id}-${k}` : clip.id,
    inTime: round(a),
    outTime: round(b),
  }));
}

/**
 * Tidy the main track: drop false starts and snap every edge to whole words
 * and sentences. Layers that were timed against the main track are moved with
 * it, and a layer that mirrors a main clip (the same source and range, e.g. a
 * talking-head PiP over a screencast) is cut the same way.
 */
export function tidyCuts(clips, wordsBySource, { durations = {} } = {}) {
  const main = clips.filter((c) => !c.track);
  const layers = clips.filter((c) => c.track);

  // Each original main clip -> the pieces it became. Snap first (an extended
  // edge can take in a stumble), then drop false starts. The cuts a dropped
  // false start leaves are on word edges already and must stay where they are:
  // reaching back for a sentence start would put the false start back.
  const groups = main.map((c, n) => {
    const words = wordsBySource[c.source] ?? [];
    if (!words.length) return { old: c, pieces: [c] };
    const snapped = snapToSentences(c, words, { lockOut: joined(c, main[n + 1]) });
    const pieces = dropRestarts(snapped, words);
    return { old: c, pieces: pieces.filter((p) => p.outTime - p.inTime >= MIN_PIECE) };
  });

  let oldOff = 0;
  let newOff = 0;
  for (const g of groups) {
    g.oldStart = oldOff;
    oldOff += g.old.outTime - g.old.inTime;
    g.newStarts = g.pieces.map((p) => {
      const s = newOff;
      newOff += p.outTime - p.inTime;
      return s;
    });
  }

  // Old assembled time -> new assembled time, through the source time it shows.
  const mapTime = (t) => {
    for (const g of groups) {
      const len = g.old.outTime - g.old.inTime;
      // Layers are timed to clip edges; land them on the new edge exactly.
      if (Math.abs(t - g.oldStart) < 0.05) return g.newStarts[0] ?? newOff;
      if (Math.abs(t - (g.oldStart + len)) < 0.05) {
        const last = g.pieces.length - 1;
        if (last >= 0) return g.newStarts[last] + g.pieces[last].outTime - g.pieces[last].inTime;
      }
      if (t > g.oldStart + len + 1e-3) continue;
      const src = g.old.inTime + Math.max(0, t - g.oldStart);
      for (let k = 0; k < g.pieces.length; k++) {
        const p = g.pieces[k];
        if (src < p.inTime) return g.newStarts[k];
        if (src <= p.outTime) return g.newStarts[k] + (src - p.inTime);
      }
      const last = g.pieces.length - 1;
      return last < 0 ? g.newStarts[0] ?? newOff : g.newStarts[last] + (g.pieces[last].outTime - g.pieces[last].inTime);
    }
    return newOff + (t - oldOff);
  };

  const newLayers = [];
  for (const l of layers) {
    const aIn = l.assembledInTime ?? 0;
    const aOut = l.assembledOutTime ?? aIn + (l.outTime - l.inTime);
    const mirror = groups.find((g) =>
      Math.abs(g.oldStart - aIn) < 0.05 && g.old.source === l.source && Math.abs(g.old.inTime - l.inTime) < 0.05);
    if (mirror) {
      mirror.pieces.forEach((p, k) => newLayers.push({
        ...l,
        id: k ? `${l.id}-${k}` : l.id,
        inTime: p.inTime,
        outTime: p.outTime,
        assembledInTime: round(mirror.newStarts[k]),
        assembledOutTime: round(mirror.newStarts[k] + p.outTime - p.inTime),
      }));
      continue;
    }
    const nIn = mapTime(aIn);
    const nOut = Math.max(nIn + MIN_PIECE, mapTime(aOut));
    const max = durations[l.source];
    const outTime = l.inTime + (nOut - nIn);
    newLayers.push({
      ...l,
      outTime: round(max != null ? Math.min(max, outTime) : outTime),
      assembledInTime: round(nIn),
      assembledOutTime: round(nOut),
    });
  }
  return [...groups.flatMap((g) => g.pieces), ...newLayers];
}

/**
 * Read every main-track cut: its text, the words either side, and what looks
 * wrong with it. For the agent's `check_cuts` tool and for a human to skim.
 */
export function checkCuts(clips, wordsBySource) {
  const report = [];
  let offset = 0;
  const main = clips.filter((x) => !x.track);
  for (const [n, c] of main.entries()) {
    const words = wordsBySource[c.source] ?? [];
    const entry = { id: c.id, source: c.source, inTime: c.inTime, outTime: c.outTime, at: round(offset) };
    offset += c.outTime - c.inTime;
    const range = words.length ? wordRange(words, c.inTime, c.outTime) : null;
    if (!range) {
      entry.issues = words.length ? ["no speech in this cut"] : ["no transcript"];
      report.push(entry);
      continue;
    }
    const [i, j] = range;
    const text = (a, b) => words.slice(Math.max(0, a), Math.max(0, b)).map((w) => w.text).join(" ");
    entry.text = text(i, j + 1);
    entry.before = text(i - 6, i);
    entry.after = text(j + 1, j + 7);
    const issues = [];
    if (words[i].start < c.inTime - 0.05) issues.push(`cuts into the first word "${words[i].text}"`);
    if (words[j].end > c.outTime + 0.05) issues.push(`cuts into the last word "${words[j].text}"`);
    if (j + 1 < words.length && mid(words[j + 1]) > c.outTime && words[j + 1].start < c.outTime - 0.05) {
      issues.push(`drops "${words[j + 1].text}", which starts before the cut`);
    }
    // A deliberate join (a stumble cut out between two close takes) is meant to
    // run on mid-sentence; it is reported as the join, to be read, not flagged.
    if (joined(main[n - 1], c)) entry.joinedFromPrevious = true;
    else if (!isBoundary(words, i)) issues.push("starts mid-sentence");
    if (joined(c, main[n + 1])) entry.joinsNext = true;
    else if (!isBoundary(words, j + 1)) issues.push("ends mid-sentence");
    for (const [from, to] of findRestarts(words, i, j)) {
      issues.push(`false start at ${words[from].start.toFixed(2)}s: "${text(from, to)}" is said again`);
    }
    entry.issues = issues;
    report.push(entry);
  }
  return report;
}
