// Thin client for the ave HTTP API. The service reads project files directly
// (durations, transcripts — see projects.js) but writes here, so the server
// stays the single validator. With AVE_WRITE=file, the genai CLI skips the API
// and writes straight into ave.json (the one state file), for when ave is not
// running; the server reads the same file back.

import { writeTimeline, updateAve } from "../server/lib/ave-project.js";
import { projectDir } from "./projects.js";

const baseUrl = () => (process.env.AVE_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

export function writeMode() {
  return (process.env.AVE_WRITE || "api").toLowerCase();
}

async function postJson(url, body, signal) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${url} ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

/** Write the working timeline. PUT /editor (or straight to ave.json in file mode). */
export async function putClips(project, state, { signal } = {}) {
  if (writeMode() === "file") {
    writeTimeline(project, state);
    return { written: "file" };
  }

  const res = await fetch(`${baseUrl()}/api/projects/${encodeURIComponent(project)}/editor`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(state),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ave PUT /editor ${res.status}: ${text.slice(0, 300)}`);
  return { written: "api", ...(text ? JSON.parse(text) : {}) };
}

/**
 * Save a named edit snapshot — the "Edits" entries on the project page. The
 * server timestamps it into ave.edits and takes the display name from
 * state.name, so the name has to be in the body.
 */
export async function saveEdit(project, state, { signal } = {}) {
  if (writeMode() === "file") {
    const epoch = Date.now();
    const id = `edit-${epoch}`;
    updateAve(project, (ave) => {
      ave.edits = [
        { id, epoch, name: state.name ?? null, prompt: state.prompt ?? null, state },
        ...(ave.edits ?? []).filter((e) => e.id !== id),
      ];
      return ave;
    });
    return { written: "file", filename: `${id}.json`, epoch };
  }

  const url = `/api/projects/${encodeURIComponent(project)}/ave-edits`;
  return { written: "api", ...(await postJson(`${baseUrl()}${url}`, state, signal)) };
}

/** Overwrite a saved edit's state. PUT /ave-edits/<id>.json (or straight to ave.json in file mode). */
export async function updateEdit(project, id, state, { signal } = {}) {
  if (writeMode() === "file") {
    updateAve(project, (ave) => {
      const entry = (ave.edits ?? []).find((e) => e.id === id);
      if (!entry) throw new Error(`no saved edit "${id}" in project "${project}"`);
      entry.state = state;
      return ave;
    });
    return { written: "file" };
  }

  const res = await fetch(`${baseUrl()}/api/projects/${encodeURIComponent(project)}/ave-edits/${encodeURIComponent(`${id}.json`)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(state),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ave PUT /ave-edits ${res.status}: ${text.slice(0, 300)}`);
  return { written: "api" };
}

export async function ping({ signal } = {}) {
  try {
    const res = await fetch(`${baseUrl()}/api/projects`, { signal });
    return res.ok;
  } catch {
    return false;
  }
}
