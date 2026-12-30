// HTTP front for the genai editor.
//
// Editing endpoints:
//   POST /plan         { project, instruction }   propose clips, write nothing
//   POST /edit         { project, instruction }   propose clips, apply to timeline
//   POST /create-edit  { project, instruction, vision? }   propose + save a whole edit
//
// Agent endpoints:
//   POST /agent/chat   { project, instruction, sessionId? }   OpenAI SDK agent turn
//   GET  /agent/sessions?project=<name>       list chat sessions for a project
//
//   GET  /health                                  model backend + ave reachability
//   GET  /projects                                project names on disk
//
// `vision: true` on /create-edit looks at the footage first (slow) and cuts
// against what the frames show.

import http from "node:http";
import { ping } from "./ave.js";
import { DEFAULT_MODEL, createSavedEdit, editProject } from "./genai-editor.js";
import { listModels } from "./backend.js";
import { listProjects } from "./projects.js";
import { runAgentTurn, loadSession, persistMessages } from "./agent.js";
import { listSessions } from "./db.js";

const PORT = Number(process.env.PORT || 3010);
const HOST = process.env.HOST || "127.0.0.1";

function json(res, code, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(code, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`);
  const route = `${req.method} ${url.pathname}`;

  try {
    if (route === "GET /health") {
      let models = [];
      let backendUp = true;
      try {
        models = await listModels();
      } catch {
        backendUp = false;
      }
      return json(res, 200, {
        ok: true,
        model: DEFAULT_MODEL(),
        backend: { up: backendUp, models },
        ave: { up: await ping(), write: (process.env.AVE_WRITE || "api") },
        projects: listProjects(),
      });
    }

    if (route === "GET /projects") {
      return json(res, 200, { projects: listProjects() });
    }

    if (route === "GET /agent/sessions") {
      const project = url.searchParams.get("project");
      if (!project) return json(res, 400, { error: "project query param is required" });
      return json(res, 200, { project, sessions: await listSessions(project) });
    }

    if (route === "POST /agent/chat") {
      const body = await readBody(req);
      const { project, instruction, sessionId } = body;
      if (typeof project !== "string" || !project) {
        return json(res, 400, { error: "project is required" });
      }
      if (typeof instruction !== "string" || !instruction.trim()) {
        return json(res, 400, { error: "instruction is required" });
      }
      const result = await runAgentTurn(project, instruction.trim(), { sessionId });
      return json(res, 200, result);
    }

    if (route === "POST /plan" || route === "POST /edit" || route === "POST /create-edit") {
      const body = await readBody(req);
      const { project, instruction, model } = body;
      if (typeof project !== "string" || !project) {
        return json(res, 400, { error: "project is required" });
      }
      if (typeof instruction !== "string" || !instruction.trim()) {
        return json(res, 400, { error: "instruction is required" });
      }
      const chosen = model || DEFAULT_MODEL();
      const maxSeconds = Number(body.maxSeconds) > 0 ? Number(body.maxSeconds) : undefined;

      if (route === "POST /create-edit") {
        const result = await createSavedEdit(project, instruction, {
          model: chosen,
          save: body.save !== false,
          maxSeconds,
          vision: body.vision === true,
        });
        return json(res, 200, result);
      }

      const apply = route === "POST /edit" && body.apply !== false;
      const result = await editProject(project, instruction, { model: chosen, apply, maxSeconds });
      return json(res, 200, result);
    }

    return json(res, 404, { error: `no route for ${route}` });
  } catch (err) {
    return json(res, 500, { error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ave genai-editor on http://${HOST}:${PORT} (model ${DEFAULT_MODEL()})`);
});
