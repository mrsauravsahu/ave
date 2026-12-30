import { spawn } from "child_process";
import { closeSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, writeFileSync } from "fs";
import path from "path";

// Runs of the genai-editor CLI that outlive the request that started them. A plan
// can take over half an hour, far longer than a browser keeps a request open, so
// the run is its own detached process journalled under the project's .ave/ dir:
// the page can close, the phone can sleep, the server can restart. Whoever asks
// next reads where it got to.

// jobId -> the child, while this server is the one that started it.
const children = new Map();

const jobsDir = (projectDir) => path.join(projectDir, ".ave", "genai-jobs");
const fileOf = (projectDir, id, ext) => path.join(jobsDir(projectDir), `${id}.${ext}`);

function persist(projectDir, job) {
  const file = fileOf(projectDir, job.id, "json");
  writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2) + "\n", "utf-8");
  renameSync(`${file}.tmp`, file);
}

/** The end of a file; debug logging makes these too long to read whole. */
function tail(file, bytes = 64 * 1024) {
  try {
    const size = statSync(file).size;
    const length = Math.min(size, bytes);
    const buffer = Buffer.alloc(length);
    const fd = openSync(file, "r");
    try {
      readSync(fd, buffer, 0, length, size - length);
    } finally {
      closeSync(fd);
    }
    return buffer.toString("utf-8");
  } catch {
    return "";
  }
}

const lastMatch = (text, re) => [...text.matchAll(re)].at(-1)?.[1]?.trim() ?? null;

/** The CLI's own error line, without the debug output printed ahead of it. */
export function cliError(stderr) {
  return lastMatch(stderr, /^genai-editor: (.*)$/gm)?.slice(0, 2000) ?? null;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Record how a finished run ended: it succeeded if it printed its result. */
function settle(projectDir, job) {
  if (job.status !== "running") return job;
  const stdout = tail(fileOf(projectDir, job.id, "out"), 16 * 1024 * 1024);
  const start = stdout.indexOf("{");
  try {
    job.result = JSON.parse(stdout.slice(start));
    job.status = "completed";
  } catch {
    job.status = "failed";
    job.error = cliError(tail(fileOf(projectDir, job.id, "log"))) ?? "The run stopped before it finished.";
  }
  job.finishedAt = new Date().toISOString();
  persist(projectDir, job);
  return job;
}

/** A job as it stands now, or null. Picks up runs a previous server started. */
export function readGenaiJob(projectDir, id) {
  let job;
  try {
    job = JSON.parse(readFileSync(fileOf(projectDir, id, "json"), "utf-8"));
  } catch {
    return null;
  }
  if (job.status !== "running") return job;
  if (!children.has(id) && !alive(job.pid)) return settle(projectDir, job);
  job.progress = lastMatch(tail(fileOf(projectDir, id, "log")), /^\[progress\] (.*)$/gm);
  return job;
}

/** A project's jobs, newest first. */
export function listGenaiJobs(projectDir) {
  let files = [];
  try {
    files = readdirSync(jobsDir(projectDir));
  } catch {
    return [];
  }
  return files
    .filter((f) => /^job-\d+\.json$/.test(f))
    .map((f) => f.slice(0, -".json".length))
    .sort((a, b) => Number(b.slice(4)) - Number(a.slice(4)))
    .map((id) => readGenaiJob(projectDir, id))
    .filter(Boolean);
}

/** The job running on this project, if any: one at a time, the model is shared. */
export function runningGenaiJob(projectDir) {
  return listGenaiJobs(projectDir).find((j) => j.status === "running") ?? null;
}

/** Ids of the runs this server started that are still going. */
export function runningGenaiJobIds() {
  return [...children.keys()];
}

export function startGenaiJob(projectDir, { cli, args, env, instruction, vision, background = false }) {
  const job = {
    id: `job-${Date.now()}`,
    status: "running",
    instruction,
    vision,
    progress: null,
    result: null,
    error: null,
    pid: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  mkdirSync(jobsDir(projectDir), { recursive: true });
  const out = openSync(fileOf(projectDir, job.id, "out"), "w");
  const log = openSync(fileOf(projectDir, job.id, "log"), "w");
  let child;
  try {
    // A background run (a ready reel) is niced so user work stays responsive.
    const [bin, argv] = background ? ["nice", ["-n", "15", process.execPath, cli, ...args]] : [process.execPath, [cli, ...args]];
    child = spawn(bin, argv, {
      cwd: path.dirname(cli),
      env,
      detached: true,
      stdio: ["ignore", out, log],
    });
  } finally {
    closeSync(out);
    closeSync(log);
  }
  job.pid = child.pid;
  persist(projectDir, job);

  children.set(job.id, child);
  const done = () => {
    children.delete(job.id);
    const latest = JSON.parse(readFileSync(fileOf(projectDir, job.id, "json"), "utf-8"));
    settle(projectDir, latest);
  };
  child.once("close", done);
  child.once("error", done);
  child.unref();
  return job;
}

/** Stop a run. Its saved progress stays, so it can be continued later. */
export function stopGenaiJob(projectDir, id) {
  const job = readGenaiJob(projectDir, id);
  if (!job || job.status !== "running") return job;
  try {
    process.kill(-job.pid, "SIGTERM");
  } catch {
    // already gone
  }
  job.status = "failed";
  job.error = "Stopped.";
  job.finishedAt = new Date().toISOString();
  persist(projectDir, job);
  return job;
}
