import test from "node:test";
import assert from "node:assert/strict";
import { fitTextSize, textRoom } from "./text-fit.js";

const tall = { width: 2160, height: 3840 };
test("a long title shrinks to fit a 9:16 frame", () => {
  const size = fitTextSize("Build your own GenAI Workspace", 60, tall, 2160);
  assert.ok(size < 60);
  assert.ok(30 * size * 2 * 0.6 <= 2160 * 0.88 + 1);
});
test("a short title keeps its size", () => {
  assert.equal(fitTextSize("Editor + harness", 60, tall, 2160), 60);
});
test("a 9:16 crop inside a 16:9 band narrows the room to the strip", () => {
  const wide = { width: 3840, height: 2160 };
  const room = textRoom({ width: 3840, height: 2160 }, wide, 9 / 16);
  assert.equal(room, 1215);
  assert.ok(fitTextSize("Build your own GenAI Workspace", 60, wide, room) < 40);
});
test("no crop leaves the whole band", () => {
  assert.equal(textRoom({ width: 2160, height: 1215 }, tall), 2160);
});
