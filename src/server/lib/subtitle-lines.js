import { speedOf } from "./clip-speed.js";

/**
 * A clip's subtitle lines on the assembled timeline, with the changes made to
 * them in this edit. The transcript file is never changed: a line can be moved
 * (clip.subtitleShifts), trimmed, reworded or removed (clip.subtitleEdits), and
 * a split adds the second half as a line of the edit's own
 * (clip.subtitleAdded). Lines are keyed by their source start in whole ms; an
 * added line by its id.
 *
 * A part heard again (clip.subtitleRetries, source seconds) has its own words, as
 * added lines with `layer: 1`: they take the place of every other line whose
 * middle is in that part.
 *
 * The editor (src/ui/src/lib/subtitle-lines.ts) lays lines out the same way, so
 * what the timeline shows is what the render burns in.
 */

/**
 * Shortest a line may get, in seconds, when the caller gives no frame length:
 * one frame at 24fps. The render passes one frame at its own rate, the same
 * minimum every timeline element has.
 */
export const MIN_LINE = 1 / 24;

export const subtitleKey = (srcStart) => String(Math.round(srcStart * 1000));

/** True when a line of the transcript's row gives way to a part heard again. */
export const isReplaced = (clip, line) =>
  !line.layer && (clip.subtitleRetries ?? []).some((r) => (line.start + line.end) / 2 >= r.start && (line.start + line.end) / 2 < r.end);

/**
 * @param clip    the editor clip ({ inTime, outTime, subtitleShifts?, subtitleEdits?, subtitleAdded? })
 * @param entries the transcript's lines, [{ start, end, text }] in source seconds
 * @param offset  where the clip starts on the assembled timeline, in seconds
 * @param minLine shortest line kept, in seconds. Phrase captions pass 0: whisper
 *                gives a short word like "the" no length at all, and dropping it
 *                would drop it from the sentence.
 * @returns [{ key, srcStart, start, end, text }] in assembled seconds
 */
export function clipSubtitleLines(clip, entries, offset, minLine = MIN_LINE) {
  const lines = [
    ...entries.map((e) => ({ key: subtitleKey(e.start), start: e.start, end: e.end, text: e.text })),
    ...(clip.subtitleAdded ?? []).map((a) => ({ key: a.id, start: a.start, end: a.end, text: a.text, layer: a.layer })),
  ];
  const out = [];
  for (const line of lines) {
    const edit = clip.subtitleEdits?.[line.key] ?? {};
    if (edit.removed || isReplaced(clip, line)) continue;
    const a = Math.max(line.start, clip.inTime);
    const b = Math.min(line.end, clip.outTime);
    if (b < a || (b === a && (minLine > 0 || a === clip.outTime))) continue;
    const shift = clip.subtitleShifts?.[line.key] ?? 0;
    const start = Math.max(0, offset + (a - clip.inTime) / speedOf(clip) + shift + (edit.start ?? 0));
    const end = offset + (b - clip.inTime) / speedOf(clip) + shift + (edit.end ?? 0);
    if (end - start < minLine - 1e-6) continue;
    out.push({ key: line.key, srcStart: line.start, start, end, text: edit.text ?? line.text });
  }
  return out;
}
