import { Router } from "express";
import { execFile } from "child_process";
import { existsSync } from "fs";
import path from "path";
import { projectPath } from "../lib/pipeline.js";
import { cliError, listGenaiJobs, readGenaiJob, runningGenaiJob, startGenaiJob, stopGenaiJob } from "../lib/genai-jobs.js";
import { genaiOnline } from "../lib/genai-health.js";

// HTTP front for the local genai editor service (src/genai-editor). The
// service is a CLI plus a small HTTP server; this route runs the CLI rather than
// proxying to the server, so nothing has to be started separately — only Ollama
// has to be up.
//
// The CLI is given AVE_WRITE=file so it writes the new edit straight into the
// project's ave.json, which is exactly what GET /ave-edits lists. No callback
// into this process, and no dependency on the service's own port.
const router = Router({ mergeParams: true });

const CLI = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "genai-editor",
  "bin",
  "genai-editor"
);

/** Run the CLI and resolve its stdout. No timeout: a vision pass can take minutes. */
function runCli(args) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      {
        cwd: path.dirname(CLI),
        env: { ...process.env, AVE_WRITE: process.env.AVE_WRITE ?? "file" },
        maxBuffer: 64 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        if (err) {
          const detail = String(stderr || stdout || err.message || "").trim();
          return reject(new Error(cliError(detail) || detail.slice(-2000) || "genai-editor failed"));
        }
        resolve(stdout);
      }
    );
  });
}

/** Run the CLI on a project and return its result. It prints progress to stderr and only the result JSON to stdout. */
export async function runGenaiEdit(name, args) {
  const stdout = await runCli([name, ...args]);
  const start = stdout.indexOf("{");
  return start >= 0 ? JSON.parse(stdout.slice(start)) : {};
}

const validName = (name) => /^[\w.-]+$/.test(name) && !name.includes("..");

// GET /api/projects/:name/genai — is the local service usable?
router.get("/genai", async (req, res) => {
  let backend = (process.env.GENAI_BACKEND || "ollama").toLowerCase();
  let baseUrl = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  if (process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL) {
    backend = "openai";
    baseUrl = process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL;
  } else if (backend === "mlx") {
    baseUrl = process.env.MLX_BASE_URL || "http://localhost:8080";
  }
  res.json({
    available: existsSync(CLI),
    online: await genaiOnline(),
    backend,
    baseUrl,
    model: process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || "qwen3.8:27b-mlx",
  });
});

/** The checks an edit request has to pass, answered on `res` when one fails. */
function editRequest(req, res) {
  const name = req.params.name;
  if (!validName(name) || !existsSync(projectPath(name))) {
    res.status(404).json({ error: "Project not found" });
    return null;
  }
  if (!existsSync(CLI)) {
    res.status(503).json({ error: "The genai-editor service is not installed" });
    return null;
  }

  const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
  if (!instruction) {
    res.status(400).json({ error: "Describe the edit you want" });
    return null;
  }

  const args = [instruction];
  // auto: the service reads the request and answers it, changes the open
  // edit's timeline, or creates a new saved edit; the reply's `kind` says which.
  if (req.body?.mode === "auto") args.push("--auto");
  else if (req.body?.apply !== true) args.push("--save-edit");
  if (req.body?.vision === true) args.push("--vision");
  // Left out, the CLI decides from the instruction: a project ask stays on the
  // project's own clips unless it asks for footage from outside.
  if (req.body?.library === true) args.push("--library");
  else if (req.body?.library === false) args.push("--no-library");
  const maxSeconds = Number(req.body?.maxSeconds);
  if (Number.isFinite(maxSeconds) && maxSeconds > 0) args.push("--max-seconds", String(maxSeconds));
  return { name, instruction, args };
}

// GET /api/projects/:name/genai-jobs — this project's runs, newest first
router.get("/genai-jobs", (req, res) => {
  const name = req.params.name;
  if (!validName(name) || !existsSync(projectPath(name))) {
    return res.status(404).json({ error: "Project not found" });
  }
  res.json({ jobs: listGenaiJobs(projectPath(name)) });
});

// POST /api/projects/:name/genai-jobs — { instruction, vision?, maxSeconds?, library? } -> a run in the background
// Finished vision batches are kept on disk, so asking again continues a failed run.
router.post("/genai-jobs", (req, res) => {
  const edit = editRequest(req, res);
  if (!edit) return;
  const dir = projectPath(edit.name);
  const running = runningGenaiJob(dir);
  if (running) return res.status(409).json({ error: "An edit is already running for this project", job: running });

  const job = startGenaiJob(dir, {
    cli: CLI,
    args: [edit.name, ...edit.args],
    env: { ...process.env, AVE_WRITE: process.env.AVE_WRITE ?? "file" },
    instruction: edit.instruction,
    vision: req.body?.vision === true,
  });
  res.status(202).json(job);
});

const jobFor = (req) => {
  const { name, id } = req.params;
  if (!validName(name) || !/^job-\d+$/.test(id) || !existsSync(projectPath(name))) return null;
  return readGenaiJob(projectPath(name), id);
};

// GET /api/projects/:name/genai-jobs/:id — poll one run
router.get("/genai-jobs/:id", (req, res) => {
  const job = jobFor(req);
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
});

// DELETE /api/projects/:name/genai-jobs/:id — stop a run; its record and saved progress stay
router.delete("/genai-jobs/:id", (req, res) => {
  if (!jobFor(req)) return res.status(404).json({ error: "Job not found" });
  res.json(stopGenaiJob(projectPath(req.params.name), req.params.id));
});

// POST /api/projects/:name/genai — { instruction, vision?, maxSeconds?, library?, apply?, mode? } -> a saved edit,
// the timeline's new clips (apply), or with mode "auto" whichever the request asks for (kind: answer|change|create)
// One request for the whole run, so only for short ones: the editor's chat box.
router.post("/genai", async (req, res) => {
  const edit = editRequest(req, res);
  if (!edit) return;
  const { name, args } = edit;

  try {
    res.json({ ok: true, ...(await runGenaiEdit(name, args)) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
