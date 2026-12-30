import { test } from "node:test";
import assert from "node:assert/strict";
import { applyRenderRange, autoRenderIn } from "./render-range.js";

const base = () => ({
  clips: [{ id: "m", inTime: 0, outTime: 10 }, { id: "l", track: 1, inTime: 0, outTime: 4, assembledInTime: -2, assembledOutTime: 2 }],
  textOverlays: [{ inTime: 1, outTime: 3 }],
});

test("In defaults to the earliest start, and the timeline is shifted to it", () => {
  assert.equal(autoRenderIn(base()), -2);
  const { state, meltArgs: m } = applyRenderRange(base()); const meltArgs = m(25);
  assert.deepEqual(meltArgs, []);
  assert.equal(state.clips[0].gapBefore, 2);
  assert.deepEqual([state.clips[1].assembledInTime, state.clips[1].assembledOutTime], [0, 4]);
  assert.deepEqual([state.textOverlays[0].inTime, state.textOverlays[0].outTime], [3, 5]);
});
test("an In after 0 and an Out trim the render", () => {
  const { state, meltArgs: m } = applyRenderRange({ ...base(), renderIn: 1, renderOut: 5 }); const meltArgs = m(25);
  assert.deepEqual(meltArgs, ["in=25", "out=124"]);
  assert.equal(state.clips[0].gapBefore, undefined);
});
test("an In before the earliest start still shifts by it", () => {
  const { state, meltArgs: m } = applyRenderRange({ ...base(), renderIn: -3, renderOut: 5 }); const meltArgs = m(25);
  assert.equal(state.clips[0].gapBefore, 3);
  assert.deepEqual(meltArgs, ["out=199"]);
});
