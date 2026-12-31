// A whole video layer's grade: src/server/lib/layer-grade.js is `withLayerGrade` for
// the render, and layer-grade.test.mjs holds the two together.
import type { ClipFilter, EditorClip } from './api'

/** A layer's `lut` and `color` filters, by zero-based video track. */
export type LayerGrades = Record<string, ClipFilter[]>

export const isGrade = (f: ClipFilter) => f?.type === 'lut' || f?.type === 'color'

/**
 * The clip with its layer's grade among its filters. A clip with a filter or
 * adjustments of its own keeps those instead: the two never stack.
 */
export function withLayerGrade(clip: EditorClip, layerGrades: LayerGrades): EditorClip {
  const grade = layerGrades[clip.track ?? 0]
  if (!grade || clip.filters?.some(isGrade)) return clip
  return { ...clip, filters: [...(clip.filters ?? []), ...grade.filter(isGrade)] }
}

/** The clips on `track` that carry a filter or adjustments of their own. */
export const gradedClips = (clips: EditorClip[], track: number) =>
  clips.filter((c) => (c.track ?? 0) === track && c.filters?.some(isGrade))

/** The clips with those on `track` ungraded. Crops, blurs and outlines stay. */
export function clearClipGrades(clips: EditorClip[], track: number): EditorClip[] {
  const graded = new Set(gradedClips(clips, track))
  return clips.map((c) => {
    if (!graded.has(c)) return c
    const filters = c.filters!.filter((f) => !isGrade(f))
    return { ...c, filters: filters.length ? filters : undefined }
  })
}

/** The grades with the layers renumbered: a grade stays with its layer, and goes with it (null). */
export const mapLayerGrades = (grades: LayerGrades, to: (track: number) => number | null): LayerGrades =>
  Object.fromEntries(
    Object.entries(grades).flatMap(([track, grade]) => {
      const at = to(Number(track))
      return at === null ? [] : [[at, grade]]
    }),
  )
