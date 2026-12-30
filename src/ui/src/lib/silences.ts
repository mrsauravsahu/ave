import type { ClipLayout, EditorClip } from './api'
import { clipLen, speedOf } from './clip-speed.ts'

// Cut the silences out of a whole video layer, from the transcript's word timings,
// and move them to a new layer directly above, each at the moment it already had.
// Nothing else moves, so the layer is left with a gap where each silence was.

/** A transcript line: one word, in source seconds. */
export interface TimedWord {
  startTime: number
  endTime: number
}

// Breath kept around the words. Whisper's word ends run early, so more is kept
// after a word than before one (the same values as src/server/lib/word-cuts.js).
const PAD_BEFORE_WORD = 0.12
const PAD_AFTER_WORD = 0.25
/** A silence shorter than this once padded is not worth a cut, in source seconds. */
const MIN_PIECE = 0.1

/**
 * The silent stretches of a clip, in source seconds: pauses of at least `minPause`
 * between two words, or between a word and the clip's edge. A clip nobody speaks
 * in is one silence.
 */
export function clipSilences(
  clip: Pick<EditorClip, 'inTime' | 'outTime'>,
  words: TimedWord[],
  minPause: number,
): [number, number][] {
  const heard = words
    .filter((w) => w.endTime > clip.inTime && w.startTime < clip.outTime)
    .sort((a, b) => a.startTime - b.startTime)
  const out: [number, number][] = []
  const add = (from: number, to: number, afterWord: boolean, beforeWord: boolean) => {
    if (to - from < minPause - 1e-6) return
    const a = afterWord ? from + PAD_AFTER_WORD : from
    const b = beforeWord ? to - PAD_BEFORE_WORD : to
    if (b - a >= MIN_PIECE) out.push([a, b])
  }
  let end = clip.inTime
  heard.forEach((w, i) => {
    add(end, w.startTime, i > 0, true)
    end = Math.max(end, w.endTime)
  })
  add(end, clip.outTime, heard.length > 0, false)
  return out
}

export interface SilenceCut {
  /** Every clip of the edit, after the cut. */
  clips: EditorClip[]
  /** Silences moved, and their length on the timeline. */
  count: number
  seconds: number
  /** Clips left on the layer that was cut. 0 = nobody speaks on it. */
  kept: number
}

export function cutSilences(
  clips: EditorClip[],
  opts: {
    track: number
    wordsOf: (source: string, clip: EditorClip) => TimedWord[]
    minPause: number
    fps: number
    /** The box a main-track clip takes on a layer, so it looks the same there. */
    layoutOf: (clip: EditorClip) => ClipLayout
    /** Clips to leave whole (a freeze has no sound to judge). */
    skip?: (clip: EditorClip) => boolean
    /** Makes the new clips' ids unique. */
    stamp: number
  },
): SilenceCut {
  const { track, wordsOf, minPause, fps, layoutOf, skip, stamp } = opts
  // Cuts land on whole timeline frames, inwards, so they never reach into a word.
  const ceil = (t: number) => Math.ceil(t * fps - 1e-6) / fps
  const floor = (t: number) => Math.floor(t * fps + 1e-6) / fps
  const silent: EditorClip[] = []
  const out: EditorClip[] = []
  let kept = 0
  let seconds = 0
  let mainEnd = 0 // where the main track has got to
  let carry = 0 // main-track time emptied since the last clip kept on it

  for (const clip of clips) {
    const on = clip.track ?? 0
    const main = on === 0
    const start = main ? mainEnd + (clip.gapBefore ?? 0) : (clip.assembledInTime ?? 0)
    const end = main ? start + clipLen(clip) : (clip.assembledOutTime ?? start + clipLen(clip))
    if (main) mainEnd = end

    if (on !== track || clip.reference) {
      // Everything above the cut layer moves up one to make room.
      const reference =
        clip.reference && clip.reference.track > track ? { track: clip.reference.track + 1 } : clip.reference
      out.push(
        on > track || reference !== clip.reference
          ? { ...clip, ...(on > track ? { track: on + 1 } : {}), ...(reference ? { reference } : {}) }
          : clip,
      )
      continue
    }

    const speed = speedOf(clip)
    const cuts = (skip?.(clip) ? [] : clipSilences(clip, wordsOf(clip.source, clip), minPause))
      .map(([a, b]): [number, number] => [
        a <= clip.inTime ? start : ceil(start + (a - clip.inTime) / speed),
        b >= clip.outTime ? end : floor(start + (b - clip.inTime) / speed),
      ])
      .filter(([a, b]) => b - a >= 1 / fps - 1e-6)
    if (!cuts.length) {
      kept++
      out.push(carry ? { ...clip, gapBefore: (clip.gapBefore ?? 0) + carry } : clip)
      carry = 0
      continue
    }

    const spans: { a: number; b: number; quiet: boolean }[] = []
    let at = start
    for (const [a, b] of cuts) {
      if (a > at) spans.push({ a: at, b: a, quiet: false })
      spans.push({ a, b, quiet: true })
      at = b
    }
    if (end > at) spans.push({ a: at, b: end, quiet: false })

    // A fade is dropped from a clip that is cut: every piece would dip at both ends.
    const { gapBefore, filters: all, assembledInTime: _in, assembledOutTime: _out, ...rest } = clip
    const filters = all?.filter((f) => f.type !== 'transition')
    const look = filters?.length ? { ...rest, filters } : rest
    if (main) carry += gapBefore ?? 0
    spans.forEach(({ a, b, quiet }, i) => {
      const piece: EditorClip = {
        ...look,
        id: `clip-${stamp}-${out.length + silent.length}-${quiet ? 'silence' : 'speech'}`,
        inTime: i === 0 ? clip.inTime : clip.inTime + (a - start) * speed,
        outTime: i === spans.length - 1 ? clip.outTime : clip.inTime + (b - start) * speed,
      }
      if (quiet) {
        seconds += b - a
        if (main) carry += b - a
        silent.push({
          ...piece,
          track: track + 1,
          assembledInTime: a,
          assembledOutTime: b,
          ...(main ? { layout: layoutOf(clip) } : {}),
        })
        return
      }
      kept++
      if (main) {
        out.push(carry > 1e-6 ? { ...piece, gapBefore: carry } : piece)
        carry = 0
      } else out.push({ ...piece, assembledInTime: a, assembledOutTime: b })
    })
  }
  return { clips: [...out, ...silent], count: silent.length, seconds, kept }
}
