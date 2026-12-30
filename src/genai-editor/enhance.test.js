import test from "node:test";
import assert from "node:assert/strict";
import { checkStoryboard } from "./enhance.js";

const sources = ["a.mp4"];
const board = (seconds, n, extra = {}) => ({
  targetSeconds: seconds,
  scenes: Array.from({ length: n }, () => ({ source: "a.mp4", seconds: seconds / n })),
  ...extra,
});
const ctx = (instruction) => ({ sources, lutIds: new Set(), instruction });

test("a reel storyboard is held to 30 s of quick cuts", () => {
  const b = checkStoryboard(board(50, 3), ctx("create a reel from it"));
  assert.equal(b.targetSeconds, 30);
  assert.ok(b.scenes.every((s) => s.seconds <= 5));
});

test("a reel with no length defaults to 20 s", () => {
  assert.equal(checkStoryboard(board(0, 4), ctx("make a 9:16 reel")).targetSeconds, 20);
});

test("a named length is honoured up to 60 s", () => {
  assert.equal(checkStoryboard(board(45, 9), ctx("a 45 second reel")).targetSeconds, 45);
});

test("a non-reel request keeps its own length", () => {
  assert.equal(checkStoryboard(board(120, 6), ctx("a recap")).targetSeconds, 120);
});
