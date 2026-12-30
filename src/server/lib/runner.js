// The only place that starts work. In phase 2 this becomes `docker run`, in
// phase 3 a Kubernetes Jobs call — a one-file change each time, which only holds
// if nothing else in the server spawns anything.
//
// ave/lib/pipeline.js:93-99 resolves on any exit code, so a failed stage looks
// like a successful one. Rejecting on non-zero is the whole point of this file.

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AVE_STAGE = path.resolve(HERE, "..", "pipeline", "bin", "ave-stage");
const MAX_LOG_LINES = 500;

/** runs: id -> { id, stage, arg, state, exitCode, log[], startedAt, endedAt } */
const runs = new Map();

export function getRun(id) {
  return runs.get(id);
}

export function listRuns() {
  return [...runs.values()].sort((a, b) => b.startedAt - a.startedAt);
}

export function activeRun(stage, arg) {
  return listRuns().find(
    (r) => r.state === "running" && r.stage === stage && r.arg === arg,
  );
}

export function startRun(stage, arg) {
  // Stages are idempotent, but running two of the same at once would have them
  // writing the same artifacts. One at a time per (stage, arg).
  const existing = activeRun(stage, arg);
  if (existing) return { run: existing, started: false };

  const run = {
    id: randomUUID().slice(0, 8),
    stage,
    arg,
    state: "running",
    exitCode: null,
    log: [],
    startedAt: Date.now(),
    endedAt: null,
  };
  runs.set(run.id, run);

  const proc = spawn(AVE_STAGE, [stage, arg], {
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const append = (buf) => {
    for (const line of buf.toString().split("\n")) {
      if (!line.trim()) continue;
      run.log.push(line);
      if (run.log.length > MAX_LOG_LINES) run.log.shift();
    }
  };
  proc.stdout.on("data", append);
  proc.stderr.on("data", append);

  run.promise = new Promise((resolve, reject) => {
    proc.on("close", (code) => {
      run.exitCode = code;
      run.endedAt = Date.now();
      run.state = code === 0 ? "succeeded" : "failed";
      if (code === 0) resolve(run);
      else reject(new Error(`${stage} ${arg} exited ${code}`));
    });
    proc.on("error", (err) => {
      run.exitCode = -1;
      run.endedAt = Date.now();
      run.state = "failed";
      run.log.push(`process error: ${err.message}`);
      reject(err);
    });
  });
  // Nothing awaits this by default; without a handler a failed stage would take
  // the server down as an unhandled rejection.
  run.promise.catch(() => {});

  return { run, started: true };
}

export function publicRun(run) {
  if (!run) return null;
  const { promise, ...rest } = run;
  return { ...rest, durationMs: (run.endedAt ?? Date.now()) - run.startedAt };
}
