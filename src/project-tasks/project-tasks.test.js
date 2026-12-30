import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const CLI = path.resolve(import.meta.dirname, "bin", "project-tasks");
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf-8" });

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "ave-tasks-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, "template", "sub"), { recursive: true });
  writeFileSync(path.join(dir, "template", "README.md"), "hi");
  writeFileSync(path.join(dir, "template", "sub", "a.txt"), "a");
  return dir;
}

test("project copies the template into a folder that already holds the log", (t) => {
  const dir = scratch(t);
  const project = path.join(dir, "p");
  mkdirSync(project);
  writeFileSync(path.join(project, "pipeline.log"), "log");
  const r = cli("project", project, "--template", path.join(dir, "template"));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(path.join(project, "sub", "a.txt"), "utf-8"), "a");
  assert.equal(readFileSync(path.join(project, "pipeline.log"), "utf-8"), "log");
  assert.ok(existsSync(path.join(project, "public")));
});

test("project refuses to overwrite, and to copy a template that is not there", (t) => {
  const dir = scratch(t);
  const project = path.join(dir, "p");
  mkdirSync(project);
  writeFileSync(path.join(project, "README.md"), "mine");
  assert.equal(cli("project", project, "--template", path.join(dir, "template")).status, 1);
  assert.equal(readFileSync(path.join(project, "README.md"), "utf-8"), "mine");
  assert.equal(cli("project", project, "--template", path.join(dir, "nope")).status, 1);
});

test("subtitles writes an empty transcript for a source with no audio", (t) => {
  const dir = scratch(t);
  mkdirSync(path.join(dir, "p", "public"), { recursive: true });
  writeFileSync(path.join(dir, "p", "public", "a, b.mp4"), "not a video");
  const r = cli("subtitles", path.join(dir, "p"), "a, b.mp4");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(path.join(dir, "p", "public", "a, b.srt"), "utf-8"), "");
});

test("a missing task is a usage error", () => {
  assert.equal(cli().status, 2);
});
