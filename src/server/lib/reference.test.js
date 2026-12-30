import test from "node:test";
import assert from "node:assert/strict";
import { dropFromLevels } from "./reference.js";

test("dropFromLevels finds the jump in loudness and snaps it to a beat", () => {
  // 3 s quiet, then loud: the drop is at 3.0 s; the nearest beat is 3.05.
  const rms = [...Array(30).fill(0.05), ...Array(30).fill(0.6)];
  assert.equal(dropFromLevels(rms, [1.0, 2.02, 3.05, 4.1]), 3.05);
  assert.equal(dropFromLevels(rms, []), 3);
  assert.equal(dropFromLevels([0.1, 0.1], [1]), null, "too short to judge");
});
