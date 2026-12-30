import type { EditorClip } from './api'
import { speedOf } from './clip-speed'

// A clip's subtitle lines on the assembled timeline, with this edit's changes
// to them: moved (subtitleShifts), trimmed, reworded or removed
// (subtitleEdits), and the second halves of splits (subtitleAdded). The render
// lays them out the same way (src/server/lib/subtitle-lines.js). A part heard again
// (subtitleRetries) brings words of its own, on the second row (`layer` 1), which take
// the place of the first row's lines there.

/** Shortest a line may get, in seconds, when the caller gives no frame length: one frame at 24fps. */
export const MIN_LINE = 1 / 24

/** Key of a transcript line: its source start, in whole ms. */
export const subtitleKey = (srcStart: number) => String(Math.round(srcStart * 1000))

export interface SubtitleLine {
  key: string
  srcStart: number
  start: number
  end: number
  text: string
  /** 1 = the second row, words from a part heard again. */
  layer: number
  /** A first-row line that a part heard again stands in for: drawn greyed, never shown or rendered. */
  replaced?: boolean
}

export function clipSubtitleLines(
  clip: EditorClip,
  entries: { startTime: number; endTime: number; text: string }[],
  offset: number,
  /** Shortest line kept: one frame, so a line trimmed to a frame still shows. */
  minLine = MIN_LINE,
  /** Return the replaced lines too, marked, for the timeline to grey out. */
  withReplaced = false,
): SubtitleLine[] {
  const lines = [
    ...entries.map((e) => ({
      key: subtitleKey(e.startTime),
      start: e.startTime,
      end: e.endTime,
      text: e.text,
      layer: 0,
    })),
    ...(clip.subtitleAdded ?? []).map((a) => ({
      key: a.id,
      start: a.start,
      end: a.end,
      text: a.text,
      layer: a.layer ?? 0,
    })),
  ]
  const out: SubtitleLine[] = []
  for (const line of lines) {
    const edit = clip.subtitleEdits?.[line.key] ?? {}
    if (edit.removed) continue
    const mid = (line.start + line.end) / 2
    const replaced = !line.layer && (clip.subtitleRetries ?? []).some((r) => mid >= r.start && mid < r.end)
    if (replaced && !withReplaced) continue
    const a = Math.max(line.start, clip.inTime)
    const b = Math.min(line.end, clip.outTime)
    if (b <= a) continue
    const shift = clip.subtitleShifts?.[line.key] ?? 0
    const start = Math.max(0, offset + (a - clip.inTime) / speedOf(clip) + shift + (edit.start ?? 0))
    const end = offset + (b - clip.inTime) / speedOf(clip) + shift + (edit.end ?? 0)
    if (end - start < minLine - 1e-6) continue
    out.push({
      key: line.key,
      srcStart: line.start,
      start,
      end,
      text: edit.text ?? line.text,
      layer: line.layer,
      ...(replaced ? { replaced } : {}),
    })
  }
  return out
}
