// A saved text look: family, size, weight, slant, underline, a shadow and the
// box behind the text.
//
// Presets are a PROJECT setting, not part of the timeline. A look outlives the
// edit it was built for, and TIMELINE_KEYS is snapshotted into every saved edit
// — keeping presets there would mean loading an old edit silently reverted the
// styles, which is not what "saved as a preset" means to anyone.

/** Shadow offsets are in pixels at the project's own frame size. */
const MAX_SHADOW = 24

const clamp = (n, lo, hi, fallback) => {
  const v = Number(n)
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
}

const isHex6 = (c) => typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c)
const hex6 = (c, fallback) => (isHex6(c) ? c.replace('#', '').toLowerCase() : fallback)

/**
 * A text shadow, or null when it is off. Offsets are pixels at 1080 lines
 * (scaled to the frame like text sizes); negative dx is left, positive dy down.
 */
export function normaliseShadow(raw) {
  if (!raw || raw.enabled === false) return null
  return {
    dx: clamp(raw.dx, -MAX_SHADOW, MAX_SHADOW, -4),
    dy: clamp(raw.dy, -MAX_SHADOW, MAX_SHADOW, 4),
    opacity: clamp(raw.opacity, 0, 1, 0.55),
    color: hex6(raw.color, '000000'),
  }
}

/**
 * The box behind text: {color, opacity}, or null for none. Unset is the box
 * text has always had (black at 35%), so a style or a timeline from before the
 * box was a setting keeps its look; only an explicit `enabled: false` drops it.
 */
export const BACKGROUND_DEFAULT = { enabled: true, color: '000000', opacity: 0.35 }
export function normaliseBackground(raw) {
  if (raw == null) return { color: BACKGROUND_DEFAULT.color, opacity: BACKGROUND_DEFAULT.opacity }
  if (raw.enabled === false) return null
  return { color: hex6(raw.color, '000000'), opacity: clamp(raw.opacity, 0, 1, 0.35) }
}

/**
 * One preset, with every field defaulted. Anything the caller leaves out or
 * sends wrong is replaced rather than rejected: a preset is a look, and a bad
 * number should not cost the operator the rest of the form.
 */
export function normalisePreset(raw = {}, { id } = {}) {
  const shadow = raw.shadow ?? {}
  const background = normaliseBackground(raw.background)
  return {
    id: id ?? String(raw.id ?? '').trim() ?? '',
    name:
      String(raw.name ?? '')
        .trim()
        .slice(0, 60) || 'Untitled style',
    font: typeof raw.font === 'string' && raw.font.trim() ? raw.font.trim() : null,
    size: clamp(raw.size, 8, 200, 32),
    bold: raw.bold === true,
    italic: raw.italic === true,
    underline: raw.underline === true,
    color: hex6(raw.color, 'ffffff'),
    shadow:
      shadow.enabled === false || raw.shadow == null
        ? { enabled: false, dx: -4, dy: 4, opacity: 0.55, color: '000000' }
        : {
            enabled: true,
            // Negative dx is to the left, positive dy downwards: the bottom-left
            // drop the reference uses.
            dx: clamp(shadow.dx, -MAX_SHADOW, MAX_SHADOW, -4),
            dy: clamp(shadow.dy, -MAX_SHADOW, MAX_SHADOW, 4),
            opacity: clamp(shadow.opacity, 0, 1, 0.55),
            color: hex6(shadow.color, '000000'),
          },
    // Part of the look: font, size, shadow and the box behind the text.
    background: background ? { enabled: true, ...background } : { ...BACKGROUND_DEFAULT, enabled: false },
  }
}

/**
 * Looks every project has, not stored in ave.json and not editable. The soft
 * shadow is the 4 px bottom-left fade the render draws as four faded copies
 * behind the face (routes/editor.js shadowFilters); the plain "Shadow" toggle
 * defaults to the same numbers, so the two always agree.
 */
export const SOFT_SHADOW = { enabled: true, dx: -4, dy: 4, opacity: 0.55, color: '000000' }
export const BUILTIN_PRESETS = [
  {
    ...normalisePreset(
      { name: 'Soft shadow', size: 72, bold: true, shadow: SOFT_SHADOW, background: { enabled: false } },
      { id: 'soft-shadow' },
    ),
    builtin: true,
  },
]
export const isBuiltinPreset = (id) => BUILTIN_PRESETS.some((p) => p.id === id)

/** The presets a project holds, always an array, always normalised. */
export function readPresets(ave) {
  const list = ave?.settings?.textPresets
  return Array.isArray(list) ? list.map((p) => normalisePreset(p, { id: p?.id })) : []
}

/** What the API lists: the built-in looks first, then the project's own. */
export const listPresets = (ave) => [...BUILTIN_PRESETS, ...readPresets(ave)]

/** A short unique id, stable enough for a per-project list. */
export function nextPresetId(existing) {
  const taken = new Set(existing.map((p) => p.id))
  for (let n = 1; ; n++) {
    const id = `style-${n}`
    if (!taken.has(id)) return id
  }
}
