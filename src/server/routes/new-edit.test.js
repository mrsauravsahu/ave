import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "child_process";
import { copyFileSync, mkdirSync, mkdtempSync } from "fs";
import os from "os";
import path from "path";

// Projects and the media root live in temp dirs, set before the router loads.
const root = mkdtempSync(path.join(os.tmpdir(), "ave-new-edit-"));
process.env.AVE_PROJECTS_DIR = root;
process.env.AVE_MEDIA = path.join(root, "media");
const clip = path.join(root, "clip.mp4");
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=2:r=10", clip]);
const project = (name, ...files) => {
  mkdirSync(path.join(root, name, "public"), { recursive: true });
  for (const f of files) copyFileSync(clip, path.join(root, name, "public", f));
};
project("many", "a.mp4", "b.mp4");
project("one", "a.mp4", "freeze-a-500.mp4");

const express = (await import("express")).default;
const router = (await import("./editor.js")).default;
const app = express();
app.use(express.json());
app.use("/api/projects/:name", router);
const server = app.listen(0);
test.after(() => server.close());
const call = async (name, p, method = "GET", body) => {
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api/projects/${name}/${p}`, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const clips = async (name) => (await call(name, "editor")).body.clips.map((c) => c.source);

test("a new edit is empty and stays empty; the untouched draft needs no asking", async () => {
  assert.deepEqual(await clips("many"), ["a.mp4", "b.mp4"]);
  assert.deepEqual((await call("many", "editor/new", "POST", {})).body, { unsaved: false, clips: 0 });
  assert.deepEqual(await clips("many"), []);
  assert.deepEqual(await clips("many"), []);
});

test("unsaved work is left alone until told, then saved or discarded", async () => {
  const cut = { clips: [{ id: "x", source: "a.mp4", inTime: 0.5, outTime: 1 }], textOverlays: [], audioClips: [], defaultFont: "F" };
  await call("many", "editor", "PUT", cut);
  assert.deepEqual((await call("many", "editor/new", "POST", {})).body, { unsaved: true });
  assert.deepEqual(await clips("many"), ["a.mp4"]);
  assert.equal((await call("many", "editor/new", "POST", { save: true })).body.unsaved, false);
  const edits = (await call("many", "ave-edits")).body;
  assert.equal(edits.length, 1);
  assert.match(edits[0].name, /^Draft /);
  const kept = (await call("many", `ave-edit/${edits[0].filename}`)).body;
  assert.deepEqual(kept.clips, cut.clips);
  assert.equal((await call("many", "editor")).body.defaultFont, "F");
  // That edit opened again is saved work: nothing to ask.
  await call("many", "editor", "PUT", { ...cut, showSubtitles: true, hiddenTracks: [] });
  assert.equal((await call("many", "editor/new", "POST", {})).body.unsaved, false);
  await call("many", "editor", "PUT", { ...cut, clips: [{ ...cut.clips[0], outTime: 1.5 }] });
  await call("many", "editor/new", "POST", { discard: true });
  assert.equal((await call("many", "ave-edits")).body.length, 1);
});

test("a timeline emptied in the editor stays empty", async () => {
  await call("many", "editor", "PUT", { clips: [], textOverlays: [], audioClips: [] });
  assert.deepEqual(await clips("many"), []);
});

test("the only video starts on the timeline; a freeze still is not a second one", async () => {
  assert.equal((await call("one", "editor/new", "POST", {})).body.clips, 1);
  assert.deepEqual(await clips("one"), ["a.mp4"]);
  assert.equal((await call("nope", "editor/new", "POST", {})).status, 404);
});
