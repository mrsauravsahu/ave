// Task planner for the AVE agent.
//
// Every user request is first broken into subtasks with tool estimates and
// rough duration guesses. The user chooses which subtasks to run, then the
// agent executes them.

import { chat } from "./backend.js";

const PLANNER_SYSTEM = `You are a planning assistant for the AVE video editing agent.

Given the user's request and the available tools, break the request into small, sequential subtasks that the agent can execute. Each subtask must use one or more of the available tools.

Available tools and typical purposes:
- list_projects: list all AVE projects
- get_project: read sources, durations, current timeline, transcripts, aspect ratio
- list_clips: list video clips in a project
- list_library_clips: list extra footage in the library
- list_subtitles: which sources have subtitles, with cue counts and the span each covers
- get_subtitles: read one source's subtitles as SRT (or every source's)
- search_transcripts: search subtitle text in a project
- get_scene_index: build a vision-based scene index (slow, involves looking at frames)
- propose_edit: preview a working-timeline cut without writing
- propose_saved_edit: preview a complete saved edit without writing
- propose_story_edit: preview a saved edit after looking at frames (slow)
- edit_timeline: apply a cut to the working timeline
- create_saved_edit: create and save a complete edit under "Edits"

Return ONLY a JSON object in this exact shape:
{
  "summary": "one-sentence summary of what the user wants",
  "subtasks": [
    {
      "id": "1",
      "description": "short human-readable description",
      "tools": ["tool_name"],
      "estimated_seconds": 10,
      "rationale": "why this step is needed"
    }
  ]
}

Rules:
- Keep subtasks small and sequential.
- Do not combine slow vision steps with fast lookup steps in one subtask.
- estimated_seconds should be a rough guess for a local 27B model on an Apple Silicon Mac.
- If the request is just a question (e.g. "how many clips?"), the subtask should answer it directly.
- A question about subtitles or captions starts with list_subtitles. Never answer that a project has no subtitles without having called it.
- If the request asks to create/edit something, include a "confirm details" subtask before the write step unless the request is already explicit.
- If the request describes two sources happening at the same time (picture-in-picture, talking-head plus screencast, camera plus screen, layering, etc.), include an explicit multi-source-alignment subtask. That subtask must use propose_saved_edit or create_saved_edit and instruct the model to place the primary source on track 0 and the secondary source on track 1 with assembledInTime/assembledOutTime covering the span it should appear.`;

const TOOL_BASE_ESTIMATES = {
  list_projects: { base: 2, per_item: 0 },
  get_project: { base: 3, per_source: 2 },
  list_clips: { base: 2, per_item: 0 },
  list_library_clips: { base: 4, per_item: 0.1 },
  list_subtitles: { base: 2, per_source: 0.2 },
  get_subtitles: { base: 2, per_source: 1 },
  search_transcripts: { base: 3, per_source: 2 },
  get_scene_index: { base: 60, per_source: 90 },
  propose_edit: { base: 20, per_source: 15 },
  propose_saved_edit: { base: 25, per_source: 20 },
  propose_story_edit: { base: 90, per_source: 120 },
  edit_timeline: { base: 25, per_source: 20 },
  create_saved_edit: { base: 30, per_source: 20 },
};

// Per-tool scale relative to a single small model call. Used when we have a
// live benchmark for the current model.
const TOOL_CALL_SCALES = {
  list_projects: 3,
  get_project: 5,
  list_clips: 3,
  list_library_clips: 4,
  list_subtitles: 2,
  get_subtitles: 3,
  search_transcripts: 5,
  get_scene_index: 120,
  propose_edit: 25,
  propose_saved_edit: 30,
  propose_story_edit: 120,
  edit_timeline: 30,
  create_saved_edit: 35,
};

function modelName() {
  return process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || "qwen3.8:27b-mlx";
}

function speedFactor() {
  const name = modelName().toLowerCase();
  if (name.includes("70b") || name.includes("72b")) return 2.5;
  if (name.includes("32b") || name.includes("30b")) return 1.5;
  if (name.includes("8b") || name.includes("7b")) return 0.7;
  if (name.includes("mlx") && name.includes("27b")) return 1.0;
  if (name.includes("gpt-4")) return 0.8;
  if (name.includes("gpt-3.5")) return 0.4;
  return 1.0;
}

const benchmarks = new Map();

async function benchmarkModel() {
  const key = modelName();
  if (benchmarks.has(key)) return benchmarks.get(key);

  const start = Date.now();
  try {
    await chat({
      model: modelName(),
      messages: [
        { role: "system", content: "You are a helpful assistant." },
        { role: "user", content: "Respond with exactly: pong" },
      ],
      temperature: 0,
    });
  } catch {
    benchmarks.set(key, null);
    return null;
  }
  const elapsed = (Date.now() - start) / 1000;
  benchmarks.set(key, elapsed);
  return elapsed;
}

export async function getModelBenchmark() {
  return benchmarkModel();
}

function isVisionSubtask(subtask) {
  return subtask.tools.some((t) => t === "get_scene_index" || t === "propose_story_edit");
}

export function estimateSeconds(subtask, context = {}) {
  const benchmark = context.benchmark;
  const sourceCount = context.sourceCount ?? 1;

  if (benchmark && benchmark > 0) {
    let totalScale = 0;
    let counted = 0;
    for (const tool of subtask.tools) {
      const scale = TOOL_CALL_SCALES[tool] ?? 1.5;
      totalScale += scale;
      counted++;
    }
    if (counted === 0) totalScale = 1;
    const visionFactor = isVisionSubtask(subtask) ? 1.2 : 1;
    return Math.max(1, Math.round(benchmark * totalScale * visionFactor));
  }

  // Fallback to static heuristics when no benchmark is available yet.
  let seconds = 0;
  const factor = speedFactor();
  for (const tool of subtask.tools) {
    const est = TOOL_BASE_ESTIMATES[tool];
    if (!est) {
      seconds += 5;
      continue;
    }
    seconds += est.base;
    if (est.per_source) seconds += est.per_source * sourceCount;
    if (est.per_item && subtask.itemCount) seconds += est.per_item * subtask.itemCount;
  }
  return Math.max(1, Math.round(seconds * factor));
}

export async function estimatePlanSeconds(plan, context = {}) {
  const benchmark = await getModelBenchmark();
  const ctx = { ...context, benchmark };
  return plan.subtasks.map((s) => ({ ...s, estimated_seconds: estimateSeconds(s, ctx) }));
}

export function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

export async function planRequest(project, instruction, { signal } = {}) {
  const benchmark = await getModelBenchmark();

  const messages = [
    { role: "system", content: PLANNER_SYSTEM },
    { role: "user", content: `Project: ${project}\nRequest: ${instruction}` },
  ];

  const raw = await chat({
    model: modelName(),
    messages,
    schema: {
      type: "object",
      properties: {
        summary: { type: "string" },
        subtasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              description: { type: "string" },
              tools: { type: "array", items: { type: "string" } },
              estimated_seconds: { type: "number" },
              rationale: { type: "string" },
            },
            required: ["id", "description", "tools", "estimated_seconds"],
          },
        },
      },
      required: ["summary", "subtasks"],
    },
    temperature: 0.2,
    signal,
  });

  const subtasks = Array.isArray(raw?.subtasks) ? raw.subtasks : [];
  return {
    summary: typeof raw?.summary === "string" ? raw.summary : instruction,
    subtasks: subtasks.map((s) => {
      const subtask = {
        id: String(s.id ?? ""),
        description: String(s.description ?? ""),
        tools: Array.isArray(s.tools) ? s.tools.map(String) : [],
        rationale: typeof s.rationale === "string" ? s.rationale : "",
      };
      return {
        ...subtask,
        estimated_seconds: estimateSeconds(subtask, { benchmark }),
      };
    }),
  };
}

export function formatPlan(plan, { project } = {}) {
  const lines = [
    `Here's a plan for "${plan.summary}"${project ? ` in **${project}**` : ""}:`,
    "",
  ];
  for (const s of plan.subtasks) {
    const duration = formatDuration(s.estimated_seconds);
    lines.push(`${s.id}. **${s.description}** — ~${duration}`);
    if (s.rationale) lines.push(`   _${s.rationale}_`);
  }
  lines.push("");
  lines.push("Reply with the numbers you want me to run (e.g. `1, 3`, `all`, or `skip`).");
  return lines.join("\n");
}

const SELECT_ALL_RE = /^(all|yes|yeah|sure|ok|okay|do it|proceed|go ahead|run all|everything)$/i;
const SKIP_RE = /^(skip|none|no|cancel|abort|stop)$/i;
const NUMBERS_RE = /\d+/g;

export function parseSelection(text, plan) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return null;
  if (SKIP_RE.test(trimmed)) return [];
  if (SELECT_ALL_RE.test(trimmed)) return plan.subtasks.map((s) => s.id);
  const ids = new Set();
  let m;
  while ((m = NUMBERS_RE.exec(trimmed)) !== null) {
    ids.add(m[0]);
  }
  if (ids.size === 0) return null;
  return [...ids];
}
