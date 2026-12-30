import test from "node:test";
import assert from "node:assert/strict";
import { endBake, preparing, prepState, startBake } from "./render-prep.js";

test("a project that is not preparing a render has no state", () => {
  assert.equal(prepState("p"), null);
});
test("a preparing project reports the source it is baking", () => {
  preparing.add("p");
  assert.deepEqual({ ...prepState("p"), startedAt: 0 }, { kind: null, source: null, startedAt: 0, bytes: null });
  startBake("p", { kind: "framed", source: "a.mp4", part: "/nonexistent/.part" });
  const s = prepState("p");
  assert.equal(s.source, "a.mp4");
  assert.equal(s.bytes, null);
  endBake("p");
  preparing.delete("p");
  assert.equal(prepState("p"), null);
});
