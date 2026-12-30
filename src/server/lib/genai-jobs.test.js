import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { cliError, listGenaiJobs, readGenaiJob, runningGenaiJob, startGenaiJob, stopGenaiJob } from "./genai-jobs.js";

const root = mkdtempSync(path.join(os.tmpdir(), "genai-jobs-"));
test.after(() => rmSync(root, { recursive: true, force: true }));

// Stands in for the CLI: the first argument picks how the run goes.
const cli = path.join(root, "fake-cli.mjs");
writeFileSync(
  cli,
  `const mode = process.argv[2];
process.stderr.write("[progress] Reading a.mp4, batch 1 of 2\\n");
if (mode === "ok") console.log(JSON.stringify({ name: "An edit" }));
if (mode === "fail") {
  process.stderr.write('[backend] request: {"long": "debug"}\\n');
  process.stderr.write("genai-editor: the model produced no usable clips\\n");
  process.exit(1);
}
if (mode === "slow") await new Promise((r) => setTimeout(r, 60000));
`,
);

let n = 0;
const projectDir = () => {
  const dir = path.join(root, `project-${++n}`);
  mkdirSync(dir);
  return dir;
};
const start = (dir, mode) =>
  startGenaiJob(dir, { cli, args: [mode], env: process.env, instruction: "cut it", vision: true });

async function settled(dir, id) {
  for (let i = 0; i < 100; i++) {
    const job = readGenaiJob(dir, id);
    if (job.status !== "running") return job;
    await sleep(50);
  }
  throw new Error("the job never finished");
}

test("a finished run keeps its result", async () => {
  const dir = projectDir();
  const job = await settled(dir, start(dir, "ok").id);
  assert.equal(job.status, "completed");
  assert.deepEqual(job.result, { name: "An edit" });
  assert.equal(job.instruction, "cut it");
  assert.equal(job.vision, true);
});

test("a failed run reports the CLI's error, not the debug output before it", async () => {
  const dir = projectDir();
  const job = await settled(dir, start(dir, "fail").id);
  assert.equal(job.status, "failed");
  assert.equal(job.error, "the model produced no usable clips");
});

test("a running job shows its latest progress and can be stopped", async () => {
  const dir = projectDir();
  const { id } = start(dir, "slow");
  let job;
  for (let i = 0; i < 100 && !job?.progress; i++) {
    await sleep(50);
    job = readGenaiJob(dir, id);
  }
  assert.equal(job.progress, "Reading a.mp4, batch 1 of 2");
  assert.equal(runningGenaiJob(dir)?.id, id);

  assert.equal(stopGenaiJob(dir, id).error, "Stopped.");
  await sleep(200);
  assert.equal(readGenaiJob(dir, id).status, "failed");
  assert.equal(readGenaiJob(dir, id).error, "Stopped.");
  assert.equal(runningGenaiJob(dir), null);
});

test("a run whose process died while no server was watching gets settled", () => {
  const dir = projectDir();
  mkdirSync(path.join(dir, ".ave", "genai-jobs"), { recursive: true });
  const write = (id, ext, text) => writeFileSync(path.join(dir, ".ave", "genai-jobs", `${id}.${ext}`), text);
  const record = (id) => JSON.stringify({ id, status: "running", pid: 2 ** 22 + 1 });

  write("job-1", "json", record("job-1"));
  write("job-1", "out", '{"name":"Finished while the server was down"}');
  write("job-2", "json", record("job-2"));
  write("job-2", "out", "");
  write("job-2", "log", "");

  const [newest, oldest] = listGenaiJobs(dir);
  assert.equal(newest.id, "job-2");
  assert.equal(newest.status, "failed");
  assert.equal(newest.error, "The run stopped before it finished.");
  assert.equal(oldest.status, "completed");
  assert.equal(oldest.result.name, "Finished while the server was down");
});

test("cliError takes the last error line", () => {
  assert.equal(cliError("genai-editor: first\nnoise\ngenai-editor: second\n"), "second");
  assert.equal(cliError("no error here"), null);
});
