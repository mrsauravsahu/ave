import test from "node:test";
import assert from "node:assert/strict";
import { ASPECT_RATIO, FRAME_FOR_ASPECT, containersFor, joinAspect, splitAspect } from "./aspects.ts";
import { ASPECTS, outputFrameFor } from "../../../server/lib/aspects.js";

test("an aspect key is two settings, and the pickers and the server list the same keys", () => {
  assert.deepEqual(splitAspect("4:3-in-9:16"), { frame: "9:16", container: "4:3" });
  assert.deepEqual(splitAspect("16:9"), { frame: "16:9", container: null });
  assert.equal(joinAspect("9:16", "4:3"), "4:3-in-9:16");
  assert.equal(joinAspect("16:9", "4:3"), "16:9", "a container that cannot be full width is dropped");
  assert.deepEqual(containersFor("16:9"), []);
  assert.deepEqual(Object.keys(ASPECT_RATIO).sort(), Object.keys(ASPECTS).sort());
  for (const k of Object.keys(ASPECTS)) {
    assert.equal(ASPECT_RATIO[k], ASPECTS[k].ratio);
    const a = FRAME_FOR_ASPECT[k], b = outputFrameFor(k);
    assert.ok(Math.abs(a.width / a.height - b.width / b.height) < 1e-9);
  }
});
