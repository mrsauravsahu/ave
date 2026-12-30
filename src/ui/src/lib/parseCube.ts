export interface CubeData {
  size: number;
  data: Float32Array;
}

/**
 * Parse an Adobe .cube 3D LUT.
 *
 * The grid dimension keyword is LUT_3D_SIZE — every LUT in the Film-Luts
 * library uses it. LUT_SIZE is accepted too,
 * since some exporters emit that spelling.
 */
export function parseCube(text: string): CubeData {
  const HEADER_KEYS = ["LUT_3D_SIZE", "LUT_SIZE", "LUT_1D_SIZE", "DOMAIN_MIN", "DOMAIN_MAX", "TITLE"];
  let size = 0;
  const entries: number[] = [];

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (HEADER_KEYS.some((k) => line.startsWith(k))) {
      const m = /^LUT_(?:3D_)?SIZE\s+(\d+)/.exec(line);
      if (m) size = parseInt(m[1], 10);
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      entries.push(parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2]));
    }
  }

  // A size that does not match the data would upload a malformed 3D texture and
  // silently render black, so fail loudly instead.
  if (size <= 0) throw new Error("parseCube: missing LUT_3D_SIZE");
  if (entries.length !== size * size * size * 3) {
    throw new Error(`parseCube: expected ${size ** 3} entries for LUT_3D_SIZE ${size}, got ${entries.length / 3}`);
  }

  return { size, data: new Float32Array(entries) };
}

/**
 * Chain two LUTs into one: `second` applied to the output of `first`, which is
 * the order the render applies them in (an HDR correction, then the grade).
 * The result keeps `first`'s grid, sampled trilinearly out of `second`.
 */
export function composeCubes(first: CubeData, second: CubeData): CubeData {
  const n = second.size;
  const out = new Float32Array(first.data.length);
  // Trilinear lookup in `second`, matching how the shader samples a 3D texture.
  const at = (r: number, g: number, b: number, c: number) =>
    second.data[((b * n + g) * n + r) * 3 + c];
  for (let i = 0; i < first.data.length; i += 3) {
    const pos = [0, 1, 2].map((c) => {
      const v = Math.min(1, Math.max(0, first.data[i + c])) * (n - 1);
      const lo = Math.floor(v);
      return { lo, hi: Math.min(n - 1, lo + 1), f: v - lo };
    });
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = 0; k < 8; k++) {
        const [x, y, z] = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
        const w = (x ? pos[0].f : 1 - pos[0].f) * (y ? pos[1].f : 1 - pos[1].f) * (z ? pos[2].f : 1 - pos[2].f);
        if (w > 0) acc += w * at(x ? pos[0].hi : pos[0].lo, y ? pos[1].hi : pos[1].lo, z ? pos[2].hi : pos[2].lo, c);
      }
      out[i + c] = acc;
    }
  }
  return { size: first.size, data: out };
}
