// One clip's setting given to the other clips on its layer: what each tab of the
// clip sheet sets, how two clips compare on it, and how it is copied.
import type { ClipFilter, ClipLayout, EditorClip } from './api'
import { zoomOf } from './clip-zoom.ts'
import { scaleBox } from './layer-box.ts'

const LAYER_SETTINGS = ['zoom', 'scale', 'rotation', 'position', 'crop', 'effects'] as const
export type LayerSetting = (typeof LAYER_SETTINGS)[number]
export const isLayerSetting = (tab: string): tab is LayerSetting => (LAYER_SETTINGS as readonly string[]).includes(tab)

/** The box a clip plays in, with the default for a clip that has none. */
type LayoutOf = (clip: EditorClip) => ClipLayout

/** The filter types a setting is made of. */
const FILTERS: Partial<Record<LayerSetting, ClipFilter['type'][]>> = { crop: ['crop'], effects: ['blur', 'outline'] }

const filterKey = (f: ClipFilter) => {
  if (f.type === 'crop') {
    const r = f.rect
    if (r) return ['crop', r.x, r.y, r.width, r.height]
    return ['crop', f.aspectRatio, f.stretch === true, ...(f.stretch ? [] : [f.offsetX ?? 0, f.offsetY ?? 0])]
  }
  if (f.type === 'blur') return ['blur', f.strength, f.area ?? 0]
  if (f.type === 'outline') return ['outline', f.width, f.color]
  return [f.type]
}

/** A clip's value for a setting, as a comparable string. */
function keyOf(clip: EditorClip, setting: LayerSetting, layoutOf: LayoutOf): string {
  const tenths = (...n: number[]) => JSON.stringify(n.map((v) => Math.round(v * 10)))
  const box = layoutOf(clip)
  if (setting === 'zoom') return JSON.stringify(zoomOf(clip))
  if (setting === 'scale') return tenths(box.width)
  if (setting === 'position') return tenths(box.x + box.width / 2, box.y + box.height / 2)
  if (setting === 'rotation') return tenths(Number(clip.rotate) || 0)
  const types = FILTERS[setting]!
  return JSON.stringify(types.flatMap((t) => (clip.filters ?? []).filter((f) => f.type === t).map(filterKey)))
}

/** `to` with `from`'s value for one setting; everything else of `to` stays. */
export function copySetting(from: EditorClip, to: EditorClip, setting: LayerSetting, layoutOf: LayoutOf): EditorClip {
  if (setting === 'zoom') return { ...to, zoom: zoomOf(from) ?? undefined }
  if (setting === 'rotation') return { ...to, rotate: from.rotate || undefined }
  // The Scale slider's number is the box's width; each clip keeps its own shape.
  if (setting === 'scale') return { ...to, layout: scaleBox(layoutOf(to), layoutOf(from).width) }
  if (setting === 'position') {
    const a = layoutOf(from)
    const b = layoutOf(to)
    return {
      ...to,
      layout: { ...b, x: a.x + a.width / 2 - b.width / 2, y: a.y + a.height / 2 - b.height / 2 },
    }
  }
  const types = FILTERS[setting]!
  const mine = (f: ClipFilter) => types.includes(f.type)
  const filters = [
    ...(to.filters ?? []).filter((f) => !mine(f)),
    ...(from.filters ?? []).filter(mine).map((f) => ({ ...f })),
  ]
  return { ...to, filters: filters.length ? filters : undefined }
}

/**
 * The other clips on `from`'s layer that a copy would change, and how many of those
 * have a value of their own (not the default) that it would replace.
 */
export function settingTargets(clips: EditorClip[], from: EditorClip, setting: LayerSetting, layoutOf: LayoutOf) {
  const key = (c: EditorClip) => keyOf(c, setting, layoutOf)
  // Compared with the copy, not with `from`: a box at its size limit cannot reach `from`'s scale.
  const changes = (c: EditorClip) => key(copySetting(from, c, setting, layoutOf)) !== key(c)
  const targets = clips.filter((c) => c.id !== from.id && (c.track ?? 0) === (from.track ?? 0) && changes(c))
  const own = targets.filter(
    (c) => key(c) !== key({ ...c, layout: undefined, rotate: undefined, zoom: undefined, filters: undefined }),
  )
  return { targets, own: own.length }
}
