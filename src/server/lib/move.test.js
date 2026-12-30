import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { moveFile, moveDir } from "./move.js";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ave-move-"));

test("moveFile moves, creating the destination dir", () => {
  const src = path.join(tmp, "a.mp4");
  writeFileSync(src, "bytes");
  const dest = path.join(tmp, "nested", "deeper", "b.mp4");
  moveFile(src, dest);
  assert.equal(readFileSync(dest, "utf-8"), "bytes");
  assert.equal(existsSync(src), false);
});

test("moveDir moves a whole clip dir", () => {
  const src = path.join(tmp, "clip");
  mkdirSync(src, { recursive: true });
  writeFileSync(path.join(src, "master.mp4"), "bytes");
  const dest = path.join(tmp, "trash", "clip");
  moveDir(src, dest);
  assert.equal(readFileSync(path.join(dest, "master.mp4"), "utf-8"), "bytes");
  assert.equal(existsSync(src), false);
});

// Only EXDEV is recoverable. A missing source is a real failure and has to stay
// one, or an upload that moved nothing would report success.
test("an error that is not EXDEV propagates", () => {
  assert.throws(() => moveFile(path.join(tmp, "missing.mp4"), path.join(tmp, "x.mp4")), {
    code: "ENOENT",
  });
  assert.throws(() => moveDir(path.join(tmp, "missing-dir"), path.join(tmp, "y")), {
    code: "ENOENT",
  });
});
