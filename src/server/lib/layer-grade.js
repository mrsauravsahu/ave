// A whole video layer's grade. An edit keeps it in `layerGrades`, by zero-based
// track: { "1": [{ type: 'lut', ... }, { type: 'color', ... }] } grades V2.
// src/ui/src/lib/layer-grade.ts is the same function for the preview.

const isGrade = (f) => f?.type === 'lut' || f?.type === 'color'

/**
 * The clip with its layer's grade among its filters. A clip with a filter or
 * adjustments of its own keeps those instead: the two never stack.
 */
export function withLayerGrade(clip, layerGrades) {
  const grade = layerGrades?.[clip.track ?? 0]
  if (!Array.isArray(grade) || clip.filters?.some(isGrade)) return clip
  return { ...clip, filters: [...(clip.filters ?? []), ...grade.filter(isGrade)] }
}
