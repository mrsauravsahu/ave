import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync } from "fs";
import os from "os";
import path from "path";

// Projects live in a temp dir, set before the router (and pipeline) load.
const projects = mkdtempSync(path.join(os.tmpdir(), "ave-projects-route-"));
process.env.AVE_PROJECTS_DIR = projects;
process.env.AVE_CHATS_DB = `ave-test-projects-route-${process.pid}`;
mkdirSync(path.join(projects, "2026-12-13-me-old-title"));
mkdirSync(path.join(projects, "2026-12-13-me-taken"));

const express = (await import("express")).default;
const router = (await import("./projects.js")).default;
const app = express();
app.use(express.json());
app.use("/api/projects", router);
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/projects`;
test.after(() => server.close());

const patch = (name, to) =>
  fetch(`${base}/${name}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: to }) });

test("a project's title can be renamed; the folder moves", async () => {
  const r = await patch("2026-12-13-me-old-title", "2026-12-13-me-new-title");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).name, "2026-12-13-me-new-title");
  assert.ok(existsSync(path.join(projects, "2026-12-13-me-new-title")));
  assert.ok(!existsSync(path.join(projects, "2026-12-13-me-old-title")));
});

test("a rename cannot clobber another project, change the date, or escape the folder", async () => {
  assert.equal((await patch("2026-12-13-me-new-title", "2026-12-13-me-taken")).status, 409);
  assert.equal((await patch("2026-12-13-me-new-title", "2025-01-01-me-x")).status, 400);
  assert.equal((await patch("2026-12-13-me-new-title", "2026-12-13-../x")).status, 400);
  assert.equal((await patch("2026-12-13-me-missing", "2026-12-13-me-y")).status, 404);
});
