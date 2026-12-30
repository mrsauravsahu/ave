import test from "node:test";
import assert from "node:assert/strict";
import { correctGamut, hasHdrTransfer, hdrCorrectionCube, parseCube } from "./hdr-preview.js";

test("an explicit HLG or PQ transfer is HDR, bare BT.2020 primaries are not", () => {
  assert.equal(hasHdrTransfer("arib-std-b67,bt2020"), true);
  assert.equal(hasHdrTransfer("smpte2084,bt2020"), true);
  assert.equal(hasHdrTransfer("unknown,bt2020"), false);
  assert.equal(hasHdrTransfer("bt709,bt709"), false);
});

test("the gamut conversion keeps grey grey and trims saturation towards it", () => {
  // Grey is grey in both gamuts, so the matrix has to leave it alone.
  const grey = correctGamut([0.5, 0.5, 0.5], 1);
  for (const v of grey) assert.ok(Math.abs(v - 0.5) < 0.01, `grey moved to ${v}`);

  // A saturated colour converted at full strength, then trimmed, lands between
  // the full conversion and its own grey.
  const full = correctGamut([0.8, 0.2, 0.2], 1);
  const trimmed = correctGamut([0.8, 0.2, 0.2], 0.7);
  const spread = (c) => Math.max(...c) - Math.min(...c);
  assert.ok(spread(trimmed) < spread(full), "the trim desaturates");
  assert.ok(spread(trimmed) > 0, "and keeps the hue");
});

test("the correction is one cube on the transfer LUT's own grid", () => {
  const text = hdrCorrectionCube();
  const { size, data } = parseCube(text);
  assert.equal(size, 33);
  assert.equal(data.length, 33 ** 3 * 3);
  // Black stays black and nothing leaves the unit cube, or the preview clips.
  assert.deepEqual(data.slice(0, 3), [0, 0, 0]);
  assert.ok(data.every((v) => v >= 0 && v <= 1));
});
