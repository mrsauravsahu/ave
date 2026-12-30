// OpenAI SDK agent loop for AVE.
//
// Every user request is first broken into subtasks by the planner. The user
// chooses which subtasks to run, and the agent executes them with tool calling.
// Chat history and pending plans are persisted per project in MongoDB.

import { chat } from "./backend.js";
import { appendMessages, loadChat, saveChat, setPlan } from "./db.js";
import { formatDuration, formatPlan, parseSelection, planRequest } from "./planner.js";
import { callTool, toolDefinitions } from "./tools.js";

const AGENT_SYSTEM = `You are the AVE editing assistant. You help the operator plan and create video edits.

You have access to tools that read AVE projects and create edits. You MUST call a tool instead of guessing filenames, durations, transcript content, or project facts.

When executing a subtask, prefer the dedicated tools:
- edit_timeline to change the working timeline
- create_saved_edit to save a complete edit under "Edits"
- propose_edit / propose_saved_edit / propose_story_edit when the user only wants a preview

After using tools, explain what you did in plain language. NEVER include raw JSON, clip arrays, or tool output dumps in your reply. Summarize clip details as a short table or bullet list with source, in/out times, and the reason for each cut.`;

const SUMMARY_SYSTEM = `You are summarizing tool results for the AVE editing assistant.

Given the user's request, the tools that were called, and the raw results, write a concise human-readable summary.

Rules:
- NEVER include raw JSON, clip arrays, or code blocks.
- Use a short table or bullet list for clip details: source, in/out times, and a brief reason.
- Mention what was written or changed (e.g., "saved under Edits as 'Morning Coffee'").
- Keep it to 2-4 sentences plus the table.`;

function model() {
  return process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || "qwen3.8:27b-mlx";
}

function cleanMessages(messages) {
  // Strip our internal ts field before sending to the model.
  return messages.map(({ ts, ...m }) => m);
}

async function runTools(assistantMessage) {
  const calls = assistantMessage.tool_calls ?? [];
  const results = [];
  for (const tc of calls) {
    let output;
    try {
      const args = JSON.parse(tc.function.arguments || "{}");
      const result = await callTool(tc.function.name, args);
      output = JSON.stringify(result);
    } catch (err) {
      output = JSON.stringify({ error: err.message });
    }
    results.push({
      role: "tool",
      tool_call_id: tc.id,
      content: output,
    });
  }
  return results;
}

function describeSubtask(subtask) {
  return `${subtask.id}. ${subtask.description} (~${formatDuration(subtask.estimated_seconds)})`;
}

/**
 * Execute a single subtask from a plan. The subtask is handed to the model as a
 * direct instruction, and the model may call one or more tools to complete it.
 * The raw tool history is then summarized into plain language for the user.
 */
async function summarizeToolRun(instruction, messages, { signal } = {}) {
  const summaryMessages = [
    { role: "system", content: SUMMARY_SYSTEM },
    {
      role: "user",
      content: `Original request: ${instruction}\n\nTool conversation:\n${JSON.stringify(
        cleanMessages(messages).slice(1),
        null,
        2,
      )}`,
    },
  ];
  const summary = await chat({
    model: model(),
    messages: summaryMessages,
    temperature: 0.3,
    signal,
  });
  return typeof summary === "string" ? summary : JSON.stringify(summary);
}

async function executeSubtask(project, subtask, { signal } = {}) {
  const tools = toolDefinitions();
  const instruction = subtask.description;
  const messages = [
    { role: "system", content: AGENT_SYSTEM },
    { role: "user", content: `[Project: ${project}]\n\n${instruction}` },
  ];

  let steps = 0;
  let toolsUsed = false;
  const maxSteps = 10;
  while (steps < maxSteps) {
    steps++;
    const reply = await chat({
      model: model(),
      messages: cleanMessages(messages),
      tools,
      toolChoice: "auto",
      signal,
    });

    if (typeof reply === "string") {
      if (toolsUsed && (reply.length > 1200 || reply.includes("{") || reply.includes("\"source\":") || reply.includes("\"clips\""))) {
        // Re-summarize through a cleaner lens so raw JSON never leaks out.
        return { subtask: subtask.id, result: await summarizeToolRun(instruction, messages, { signal }) };
      }
      if (toolsUsed) {
        return { subtask: subtask.id, result: reply };
      }
      return { subtask: subtask.id, result: reply };
    }

    if (reply.tool_calls?.length) {
      toolsUsed = true;
      const toolResults = await runTools(reply);
      messages.push(reply, ...toolResults);
      continue;
    }

    // Non-tool object reply (should not happen in agent mode).
    const text = typeof reply === "object" ? JSON.stringify(reply) : String(reply);
    return { subtask: subtask.id, result: text };
  }

  return {
    subtask: subtask.id,
    result: toolsUsed
      ? await summarizeToolRun(instruction, messages, { signal })
      : "reached the maximum number of tool steps",
  };
}

/**
 * Run one user turn against the agent. If a pending plan exists and the user is
 * selecting subtasks, execute them. Otherwise, plan the request and ask the user
 * which subtasks to run.
 */
export async function runAgentTurn(project, instruction, { sessionId, signal } = {}) {
  const session = await loadChat(project, sessionId);
  const userMessage = { role: "user", content: `[Project: ${project}]\n\n${instruction}` };
  await appendMessages(project, session.sessionId, [userMessage]);

  // If we have a pending plan, try to interpret the message as a selection.
  if (session.plan) {
    const selectedIds = parseSelection(instruction, session.plan);
    if (selectedIds !== null) {
      const selected = session.plan.subtasks.filter((s) => selectedIds.includes(s.id));
      if (selected.length === 0) {
        await setPlan(project, session.sessionId, null);
        const response = "Okay, I cancelled the plan. What would you like to do instead?";
        await appendMessages(project, session.sessionId, [{ role: "assistant", content: response }]);
        return { project, sessionId: session.sessionId, response };
      }

      const startedAt = Date.now();
      const results = [];
      for (const subtask of selected) {
        const result = await executeSubtask(project, subtask, { signal });
        results.push(result);
      }
      const elapsed = Math.round((Date.now() - startedAt) / 1000);

      await setPlan(project, session.sessionId, null);

      const summaryLines = [
        `Executed ${selected.length} subtask(s) in ${formatDuration(elapsed)}:`,
        "",
        ...results.map((r) => `**${r.subtask}**: ${r.result}`),
        "",
        "What would you like to do next?",
      ];
      const response = summaryLines.join("\n");
      await appendMessages(project, session.sessionId, [{ role: "assistant", content: response }]);
      return { project, sessionId: session.sessionId, response, results };
    }
    // Not a selection: drop the stale plan and re-plan for the new request.
    await setPlan(project, session.sessionId, null);
  }

  // Plan the request.
  const plan = await planRequest(project, instruction, { signal });
  await setPlan(project, session.sessionId, plan);

  const response = formatPlan(plan, { project });
  await appendMessages(project, session.sessionId, [{ role: "assistant", content: response }]);
  return { project, sessionId: session.sessionId, response, plan };
}

/**
 * Start or continue a chat session without running a tool loop.
 */
export async function loadSession(project, sessionId) {
  return loadChat(project, sessionId);
}

export async function persistMessages(project, sessionId, messages) {
  await saveChat(project, sessionId, messages);
}
