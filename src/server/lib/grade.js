// Per-clip colour grading: the adjustment sliders and the filter strength,
// folded with the clip's LUT into one 3D LUT.
//
// The render hands that cube to lut3d; the editor preview computes the same cube
// in the browser (src/ui/src/lib/grade.ts is this math again, and grade.test.js
// holds the two together). So a grade cannot preview one way and render another.
//
// Order, per pixel, on the gamma-coded values:
//   1. exposure, warmth, tint  -- on the source, before the LUT, so a log clip's
//                                 headroom can still be pulled back
//   2. the LUT, mixed in by its strength
//   3. highlights, shadows, contrast, saturation -- trims on the graded picture
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseCube } from "./hdr-preview.js";
import { resolveLut } from "./luts.js";

/** The sliders a `color` filter may carry, each -100..100 with 0 = untouched. */
export const COLOR_KEYS = ["exposure", "contrast", "highlights", "shadows", "saturation", "temperature", "tint"];

/** Bump when gradePixel's output changes: generated cubes are cached by name. */
const GRADE_VERSION = 1;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Only the sliders that are moved, as whole numbers in range; null if none. */
export function normalizeColor(color) {
  const out = {};
  for (const key of COLOR_KEYS) {
    const n = Math.round(Number(color?.[key]));
    if (Number.isFinite(n) && n !== 0) out[key] = Math.max(-100, Math.min(100, n));
  }
  return Object.keys(out).length ? out : null;
}

/** A filter strength, 0..100; anything unusable reads as full. */
export function normalizeStrength(strength) {
  const n = Number(strength);
  return strength == null || !Number.isFinite(n) ? 100 : Math.max(0, Math.min(100, Math.round(n)));
}

/** Trilinear lookup of one pixel in a parsed cube (red changes fastest). */
export function sampleCube({ size, data }, r, g, b) {
  const x = clamp01(r) * (size - 1), y = clamp01(g) * (size - 1), z = clamp01(b) * (size - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1), z1 = Math.min(size - 1, z0 + 1);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const at = (i, j, k) => data[((k * size + j) * size + i) * 3 + c];
    const lo = (at(x0, y0, z0) * (1 - fx) + at(x1, y0, z0) * fx) * (1 - fy) + (at(x0, y1, z0) * (1 - fx) + at(x1, y1, z0) * fx) * fy;
    const hi = (at(x0, y0, z1) * (1 - fx) + at(x1, y0, z1) * fx) * (1 - fy) + (at(x0, y1, z1) * (1 - fx) + at(x1, y1, z1) * fx) * fy;
    out[c] = lo * (1 - fz) + hi * fz;
  }
  return out;
}

/** One pixel through the whole grade. */
export function gradePixel(r, g, b, color, lut = null, strength = 100) {
  const c = color ?? {};
  // Exposure is up to two stops of light, expressed on a gamma 2.2 signal.
  const gain = 2 ** (((c.exposure ?? 0) / 100) * 2 / 2.2);
  const warm = (c.temperature ?? 0) / 100;
  const tint = (c.tint ?? 0) / 100;
  r = clamp01(r * gain * (1 + 0.15 * warm));
  g = clamp01(g * gain * (1 - 0.12 * tint));
  b = clamp01(b * gain * (1 - 0.15 * warm));

  if (lut) {
    const mix = strength / 100;
    const [lr, lg, lb] = sampleCube(lut, r, g, b);
    r = clamp01(r + (lr - r) * mix);
    g = clamp01(g + (lg - g) * mix);
    b = clamp01(b + (lb - b) * mix);
  }

  // Highlights and shadows lift or lower one end of the tones and leave black
  // and white where they are. 0.14 keeps the curve from folding back on itself.
  const y = luma(r, g, b);
  const lift = 0.14 * 6.75 * (((c.highlights ?? 0) / 100) * y * y * (1 - y) + ((c.shadows ?? 0) / 100) * (1 - y) * (1 - y) * y);
  const contrast = (c.contrast ?? 0) / 100;
  const curve = (v) => {
    v = clamp01(v + lift);
    // Up: towards an S curve, which never clips. Down: towards mid grey.
    if (contrast > 0) return v + (v * v * (3 - 2 * v) - v) * contrast;
    return 0.5 + (v - 0.5) * (1 + 0.5 * contrast);
  };
  r = curve(r);
  g = curve(g);
  b = curve(b);

  const sat = 1 + (c.saturation ?? 0) / 100;
  const grey = luma(r, g, b);
  return [clamp01(grey + (r - grey) * sat), clamp01(grey + (g - grey) * sat), clamp01(grey + (b - grey) * sat)];
}

/** The grade as a cube of `size` points a side. */
export function gradeCube(color, lut = null, strength = 100, size = 33) {
  const data = new Float32Array(size ** 3 * 3);
  let i = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const out = gradePixel(r / (size - 1), g / (size - 1), b / (size - 1), color, lut, strength);
        data[i++] = out[0];
        data[i++] = out[1];
        data[i++] = out[2];
      }
    }
  }
  return { size, data };
}

export function cubeText({ size, data }) {
  const lines = ["# Generated by ave: one clip's grade", `LUT_3D_SIZE ${size}`];
  for (let i = 0; i < data.length; i += 3) {
    lines.push(`${data[i].toFixed(6)} ${data[i + 1].toFixed(6)} ${data[i + 2].toFixed(6)}`);
  }
  return lines.join("\n") + "\n";
}

/**
 * A clip's filters with its grade settled into at most one `lut` filter, whose
 * `file` is the cube the render must apply. A plain full-strength LUT keeps its
 * own file; sliders or a lower strength are written to a cube in the project's
 * .ave/grades, named after what went into it. `file` is never taken from the
 * request: every lut and color filter is rebuilt here.
 */
export function resolveGrade(projDir, filters) {
  const list = Array.isArray(filters) ? filters : [];
  const rest = list.filter((f) => f?.type !== "lut" && f?.type !== "color");
  const lutFilter = list.find((f) => f?.type === "lut");
  const color = normalizeColor(list.find((f) => f?.type === "color"));
  const strength = normalizeStrength(lutFilter?.strength);
  const lutPath = strength > 0 && typeof lutFilter?.lut === "string" ? resolveLut(lutFilter.lut) : null;
  if (!lutPath && !color) return rest;

  if (lutPath && !color && strength === 100) {
    return [...rest, { type: "lut", lut: lutFilter.lut, file: lutPath }];
  }

  const key = JSON.stringify([GRADE_VERSION, color, lutPath, lutPath ? statSync(lutPath).mtimeMs : 0, strength]);
  const dir = path.join(projDir, ".ave", "grades");
  const file = path.join(dir, `grade_${createHash("sha1").update(key).digest("hex").slice(0, 12)}.cube`);
  if (!existsSync(file)) {
    const lut = lutPath ? parseCube(readFileSync(lutPath, "utf-8")) : null;
    const size = Math.min(65, Math.max(33, lut?.size ?? 33));
    mkdirSync(dir, { recursive: true });
    // Renamed into place, so a render cut short never leaves half a cube behind.
    const part = `${file}.${process.pid}.part`;
    writeFileSync(part, cubeText(gradeCube(color, lut, strength, size)));
    renameSync(part, file);
  }
  return [...rest, { type: "lut", lut: lutPath ? lutFilter.lut : "adjustments", file }];
}
