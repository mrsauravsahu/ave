// The HLG (BT.2100) -> BT.709 conversion, as the .cube file melt's lut3d reads.
//
// Footage from modern phones is often HLG HDR. Decoded as if it were BT.709 it
// comes out flat, and no grade can undo that, so the render converts such a
// source before its grade. This is colour maths, not a look: it is computed
// here and written to the temp dir when first needed, and ave ships no LUTs.
//
// Per HLG-coded BT.2020 pixel: inverse HLG OETF, HLG OOTF (system gamma 1.2),
// scale so a 75% signal is SDR white, soft knee, BT.2020 -> BT.709 primaries,
// BT.709 OETF.
import { existsSync, renameSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'

const SIZE = 33
const A = 0.17883277,
  B = 0.28466892,
  C = 0.55991073 // BT.2100 HLG
const GAMMA = 1.2
const Y2020 = [0.2627, 0.678, 0.0593]
const TO_709 = [
  [1.6605, -0.5876, -0.0728],
  [-0.1246, 1.1329, -0.0083],
  [-0.0182, -0.1006, 1.1187],
]
const KNEE = 0.85

const clamp = (v) => Math.min(1, Math.max(0, v))
const invOetf = (e) => (e <= 0.5 ? (e * e) / 3 : (Math.exp((e - C) / A) + B) / 12)
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const ootf = (rgb) => {
  const y = dot(Y2020, rgb)
  const gain = y > 0 ? y ** (GAMMA - 1) : 0
  return rgb.map((c) => c * gain)
}
const knee = (v) => (v <= KNEE ? v : KNEE + (1 - KNEE) * (1 - Math.exp(-(v - KNEE) / (1 - KNEE))))
const oetf709 = (v) => (v < 0.018 ? 4.5 * v : 1.099 * v ** 0.45 - 0.099)
const SCALE = 1 / ootf([0.75, 0.75, 0.75].map(invOetf))[0]

function convert(rgb) {
  const lin = ootf(rgb.map(invOetf)).map((c) => knee(c * SCALE))
  return TO_709.map((row) => oetf709(clamp(dot(row, lin))))
}

/** The conversion as .cube text, red fastest. */
export function hlgCube() {
  const lines = ['TITLE "hlg_to_709"', `LUT_3D_SIZE ${SIZE}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0']
  const at = (i) => i / (SIZE - 1)
  for (let b = 0; b < SIZE; b++)
    for (let g = 0; g < SIZE; g++)
      for (let r = 0; r < SIZE; r++)
        lines.push(
          convert([at(r), at(g), at(b)])
            .map((v) => v.toFixed(6))
            .join(' '),
        )
  return lines.join('\n') + '\n'
}

/** The conversion's file, written again whenever the temp dir was cleared. */
export function hlgLutPath() {
  const file = path.join(tmpdir(), `ave-hlg-to-709-${process.getuid?.() ?? 0}.cube`)
  if (!existsSync(file)) {
    const part = `${file}.${process.pid}`
    writeFileSync(part, hlgCube())
    renameSync(part, file)
  }
  return file
}
