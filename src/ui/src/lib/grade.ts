// Per-clip colour grading in the browser: src/server/lib/grade.js is this math for
// the render, and grade.test.js holds the two together. The preview draws the
// cube computed here, so what is on screen is what Melt will apply.
import type { CubeData } from './parseCube'

export const COLOR_KEYS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'saturation',
  'temperature',
  'tint',
] as const
export type ColorKey = (typeof COLOR_KEYS)[number]
/** Slider values, each -100..100; 0 (or absent) is untouched. */
export type ColorAdjust = Partial<Record<ColorKey, number>>

/** The sliders as the editor names them, in the order it shows them. */
export const COLOR_LABELS: Record<ColorKey, string> = {
  exposure: 'Exposure',
  contrast: 'Contrast',
  highlights: 'Highlights',
  shadows: 'Shadows',
  saturation: 'Saturation',
  temperature: 'Warmth',
  tint: 'Tint',
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** Only the sliders that are moved, as whole numbers in range; null if none. */
export function normalizeColor(color: ColorAdjust | null | undefined): ColorAdjust | null {
  const out: ColorAdjust = {}
  for (const key of COLOR_KEYS) {
    const n = Math.round(Number(color?.[key]))
    if (Number.isFinite(n) && n !== 0) out[key] = Math.max(-100, Math.min(100, n))
  }
  return Object.keys(out).length ? out : null
}

/** Trilinear lookup of one pixel in a parsed cube (red changes fastest). */
function sampleCube({ size, data }: CubeData, r: number, g: number, b: number): number[] {
  const x = clamp01(r) * (size - 1),
    y = clamp01(g) * (size - 1),
    z = clamp01(b) * (size - 1)
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    z0 = Math.floor(z)
  const x1 = Math.min(size - 1, x0 + 1),
    y1 = Math.min(size - 1, y0 + 1),
    z1 = Math.min(size - 1, z0 + 1)
  const fx = x - x0,
    fy = y - y0,
    fz = z - z0
  const out = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const at = (i: number, j: number, k: number) => data[((k * size + j) * size + i) * 3 + c]
    const lo =
      (at(x0, y0, z0) * (1 - fx) + at(x1, y0, z0) * fx) * (1 - fy) +
      (at(x0, y1, z0) * (1 - fx) + at(x1, y1, z0) * fx) * fy
    const hi =
      (at(x0, y0, z1) * (1 - fx) + at(x1, y0, z1) * fx) * (1 - fy) +
      (at(x0, y1, z1) * (1 - fx) + at(x1, y1, z1) * fx) * fy
    out[c] = lo * (1 - fz) + hi * fz
  }
  return out
}

/** One pixel through the whole grade. The order is explained in src/server/lib/grade.js. */
export function gradePixel(
  r: number,
  g: number,
  b: number,
  color: ColorAdjust | null,
  lut: CubeData | null = null,
  strength = 100,
): [number, number, number] {
  const c = color ?? {}
  const gain = 2 ** ((((c.exposure ?? 0) / 100) * 2) / 2.2)
  const warm = (c.temperature ?? 0) / 100
  const tint = (c.tint ?? 0) / 100
  r = clamp01(r * gain * (1 + 0.15 * warm))
  g = clamp01(g * gain * (1 - 0.12 * tint))
  b = clamp01(b * gain * (1 - 0.15 * warm))

  if (lut) {
    const mix = strength / 100
    const [lr, lg, lb] = sampleCube(lut, r, g, b)
    r = clamp01(r + (lr - r) * mix)
    g = clamp01(g + (lg - g) * mix)
    b = clamp01(b + (lb - b) * mix)
  }

  const y = luma(r, g, b)
  const lift =
    0.14 * 6.75 * (((c.highlights ?? 0) / 100) * y * y * (1 - y) + ((c.shadows ?? 0) / 100) * (1 - y) * (1 - y) * y)
  const contrast = (c.contrast ?? 0) / 100
  const curve = (v: number) => {
    v = clamp01(v + lift)
    if (contrast > 0) return v + (v * v * (3 - 2 * v) - v) * contrast
    return 0.5 + (v - 0.5) * (1 + 0.5 * contrast)
  }
  r = curve(r)
  g = curve(g)
  b = curve(b)

  const sat = 1 + (c.saturation ?? 0) / 100
  const grey = luma(r, g, b)
  return [clamp01(grey + (r - grey) * sat), clamp01(grey + (g - grey) * sat), clamp01(grey + (b - grey) * sat)]
}

/**
 * The grade as a cube of `size` points a side. 33 is enough for the preview and
 * quick enough to rebuild while a slider is being dragged.
 */
export function gradeCube(color: ColorAdjust | null, lut: CubeData | null = null, strength = 100, size = 33): CubeData {
  const data = new Float32Array(size ** 3 * 3)
  let i = 0
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const out = gradePixel(r / (size - 1), g / (size - 1), b / (size - 1), color, lut, strength)
        data[i++] = out[0]
        data[i++] = out[1]
        data[i++] = out[2]
      }
    }
  }
  return { size, data }
}
