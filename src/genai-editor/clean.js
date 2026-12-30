// Transcript cleaning helpers: find silences and repeated speech so the editor
// can cut them out.

import { readFileSync } from "node:fs";
import path from "node:path";
import { projectDir } from "./projects.js";

function toSeconds(t) {
  const [hms, ms] = t.replace(",", ".").split(".");
  const parts = hms.split(":").map(Number);
  const [h, m, s] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
  return h * 3600 + m * 60 + s + (ms ? Number(ms) / 1000 : 0);
}

export function parseSrt(content) {
  const blocks = content.trim().split(/\n\s*\n/);
  const entries = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    const timeLine = lines.find((l) => l.includes("-->"));
    if (!timeLine) continue;
    const [startStr, endStr] = timeLine.split("-->").map((s) => s.trim());
    const text = lines
      .slice(lines.indexOf(timeLine) + 1)
      .filter((l) => !/^\d+$/.test(l.trim()))
      .join(" ")
      .trim();
    if (!text) continue;
    entries.push({
      start: toSeconds(startStr),
      end: toSeconds(endStr),
      text,
    });
  }
  return entries;
}

export function findSrt(project, source) {
  const base = path.join(projectDir(project), "public", source.replace(/\.[^.]+$/, ""));
  for (const p of [`${base}.subtitle.srt`, `${base}.srt`]) {
    if (existsSync(p)) return p;
  }
  return null;
}

import { existsSync } from "node:fs";

/**
 * Find silence gaps in `source` longer than `threshold` seconds.
 * Returns [{ start, end, duration }, ...].
 */
export function detectSilences(project, source, threshold = 0.5) {
  const srtPath = findSrt(project, source);
  if (!srtPath) return [];
  const segments = parseSrt(readFileSync(srtPath, "utf-8"));
  const gaps = [];
  let prevEnd = 0;
  for (const seg of segments) {
    if (seg.start - prevEnd >= threshold) {
      gaps.push({
        start: Math.round(prevEnd * 1000) / 1000,
        end: Math.round(seg.start * 1000) / 1000,
        duration: Math.round((seg.start - prevEnd) * 1000) / 1000,
      });
    }
    prevEnd = Math.max(prevEnd, seg.end);
  }
  return gaps;
}

/**
 * Group per-word SRT entries into rough spoken phrases using pauses.
 */
function phraseSegments(segments, pauseThreshold = 1.0) {
  const phrases = [];
  let current = null;
  for (const seg of segments) {
    if (!current || seg.start - current.end >= pauseThreshold) {
      if (current) phrases.push(current);
      current = { start: seg.start, end: seg.end, words: [seg.text] };
    } else {
      current.end = seg.end;
      current.words.push(seg.text);
    }
  }
  if (current) phrases.push(current);
  return phrases.map((p) => ({
    start: p.start,
    end: p.end,
    text: p.words.join(" "),
  }));
}

function wordSet(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

function overlapScore(a, b) {
  const sa = wordSet(a);
  const sb = wordSet(b);
  if (!sa.size || !sb.size) return 0;
  let common = 0;
  for (const w of sa) if (sb.has(w)) common++;
  return common / Math.min(sa.size, sb.size);
}

/**
 * Find phrases that are repeated later in the transcript.
 * Returns [{ start, end, text, duplicateOf: { start, end, text }, score }, ...].
 */
export function detectRepeatedSpeech(project, source, { pauseThreshold = 0.6, minScore = 0.85, minWords = 4 } = {}) {
  const srtPath = findSrt(project, source);
  if (!srtPath) return [];
  const segments = parseSrt(readFileSync(srtPath, "utf-8"));
  const phrases = phraseSegments(segments, pauseThreshold).filter((p) => p.text.split(/\s+/).length >= minWords);
  const duplicates = [];
  for (let i = 0; i < phrases.length; i++) {
    for (let j = i + 1; j < phrases.length; j++) {
      const score = overlapScore(phrases[i].text, phrases[j].text);
      if (score >= minScore) {
        duplicates.push({
          start: phrases[j].start,
          end: phrases[j].end,
          text: phrases[j].text,
          duplicateOf: {
            start: phrases[i].start,
            end: phrases[i].end,
            text: phrases[i].text,
          },
          score: Math.round(score * 100) / 100,
        });
        break; // only flag the first duplicate for this phrase
      }
    }
  }
  return duplicates;
}

/**
 * A single helper that returns both silences and duplicate phrases for a source.
 */
export function analyseTranscript(project, source, opts = {}) {
  return {
    silences: detectSilences(project, source, opts.silenceThreshold ?? 0.5),
    duplicates: detectRepeatedSpeech(project, source, opts),
  };
}
