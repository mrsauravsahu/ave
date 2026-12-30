// The OpenCode backend: the same contract as ollama.js (hand it messages and a
// JSON schema, get the parsed object back), answered by a running OpenCode
// server instead of a local Ollama.
//
//   POST /api/experimental/generate
//   { "prompt": "...", "model": { "providerID": "...", "id": "..." } }
//   -> { "data": { "text": "..." } }
//
// The server is the background service the CLI starts, which writes its address
// and password to a registration file. Auth is HTTP Basic, user "opencode" and
// that password. Everything a machine needs to reach it is in that file, so the
// service still has no dependencies. Override with OPENCODE_BASE_URL /
// OPENCODE_PASSWORD when the server is somewhere else.
//
// Three differences from Ollama worth knowing:
//   - The route takes one prompt string, not a message array, so the system and
//     user turns are flattened, and there is a single model per call.
//   - There is no schema-constrained decoding. The schema goes into the prompt
//     as an instruction and the reply is parsed, with one repair attempt.
//   - It takes text only, so the vision (story) pass cannot use this backend.
//
// The model is named the way the OpenCode CLI names it, "provider/model",
// optionally "#variant" (see `opencode models`).

import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { request } from "./http.js";

// Where the CLI writes its background server's address and password. The state
// file carries both; the config file only the password, so they are merged.
const registrations = () => {
  const state = process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state");
  const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return [
    path.join(state, "opencode", "service.json"),
    path.join(config, "opencode", "service.json"),
  ];
};

function service() {
  const found = {};
  for (const file of registrations()) {
    if (!existsSync(file)) continue;
    try {
      Object.assign(found, JSON.parse(readFileSync(file, "utf-8")));
    } catch {
      // A half-written registration is not fatal; a later one may still answer.
    }
  }
  return found;
}

const baseUrl = () => (process.env.OPENCODE_BASE_URL || service().url || "").replace(/\/+$/, "");

function auth() {
  const password = process.env.OPENCODE_PASSWORD || service().password;
  if (!password) return {};
  return { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}` };
}

function modelRef(model) {
  const [name, variant] = String(model).split("#");
  const slash = name.indexOf("/");
  if (slash < 1 || slash === name.length - 1) {
    throw new Error(`the opencode backend needs AVE_GENAI_MODEL or GENAI_MODEL as "provider/model", got "${model}"`);
  }
  return { providerID: name.slice(0, slash), id: name.slice(slash + 1), ...(variant ? { variant } : {}) };
}

const textOf = (m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));

/** One prompt: the system turn, then the user turn, then the schema to obey. */
function promptFor(messages, schema) {
  const system = messages.filter((m) => m.role === "system").map(textOf).join("\n\n");
  const user = messages.filter((m) => m.role !== "system").map(textOf).join("\n\n");
  return [
    system,
    user,
    `Reply with a single JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(schema)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The first complete JSON value in the text, or undefined. Models wrap it in prose or a fence, and sometimes repeat it. */
function firstJson(text) {
  const trimmed = String(text).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to the more forgiving scan
  }
  const start = trimmed.search(/[{[]/);
  if (start === -1) return undefined;
  // Walk to the brace that closes the one we started at, so trailing prose or a
  // second copy of the object cannot be swallowed. A truncated reply never
  // balances, and undefined sends the caller to its repair attempt.
  const open = trimmed[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) {
      try {
        return JSON.parse(trimmed.slice(start, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export async function listModels({ signal } = {}) {
  const location = encodeURIComponent(process.cwd());
  const text = await request(`${baseUrl()}/api/model?location[directory]=${location}`, {
    headers: auth(),
    signal,
  });
  const data = JSON.parse(text);
  return (data.data ?? []).map((m) => `${m.providerID}/${m.id}`);
}

export async function chat({ model, messages, schema, signal }) {
  if (messages.some((m) => Array.isArray(m.images) && m.images.length)) {
    throw new Error("the opencode backend cannot send images; use GENAI_BACKEND=ollama for the vision pass");
  }
  if (!baseUrl()) {
    throw new Error("no OpenCode server found; run `opencode serve` or set OPENCODE_BASE_URL");
  }

  // The route is stateless, so a repair is simply the same prompt again with the
  // complaint appended. temperature has no equivalent here and is not sent.
  const ask = async (note = "") => {
    const text = await request(`${baseUrl()}/api/experimental/generate`, {
      method: "POST",
      headers: auth(),
      signal,
      body: { prompt: promptFor(messages, schema) + note, model: modelRef(model) },
    });
    return JSON.parse(text)?.data?.text ?? "";
  };

  const content = await ask();
  const parsed = firstJson(content);
  if (parsed !== undefined) return parsed;

  const retry = await ask("\n\nYour last reply was not a JSON object. Reply with the JSON object only.");
  const repaired = firstJson(retry);
  if (repaired !== undefined) return repaired;

  throw new Error(`opencode returned non-JSON content: ${retry.slice(0, 300) || content.slice(0, 300)}`);
}
