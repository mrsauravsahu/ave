// Model backend using the official OpenAI SDK.
//
// Works with any OpenAI-compatible endpoint:
//   - OpenAI: set OPENAI_API_KEY and GENAI_BACKEND=openai (or leave it unset
//     when OPENAI_API_BASE_URL points to api.openai.com)
//   - Local MLX server: GENAI_BACKEND=mlx or AVE_OPENAI_COMPATIBLE_API_BASE_URL
//   - Ollama: GENAI_BACKEND=ollama (uses OLLAMA_BASE_URL/v1)
//   - Any other /v1 server: AVE_OPENAI_COMPATIBLE_API_BASE_URL
//
// For local servers that do not require an API key, the SDK still needs a
// non-empty string; GENAI_API_KEY or a placeholder is sent.
//
// The legacy opencode backend is still available with GENAI_BACKEND=opencode.
//
// mlx_lm.server is text-only, so requests carrying frames can go to their own
// server (src/server/scripts/vision-server.sh): set AVE_VISION_BASE_URL, and AVE_VISION_MODEL
// when that server names the model differently.
//
// A hosted model (locality.js) gets the timeline's subtitles, fixed
// instructions and the operator's request, nothing else. chat() refuses one;
// chatTranscriptOnly() is the only way to reach it.

import OpenAI from 'openai'
import { isHosted } from './locality.js'
import * as opencode from './opencode.js'

const debug = () => /^(1|true|yes)$/i.test(process.env.GENAI_DEBUG ?? '')

function apiKey() {
  return process.env.OPENAI_API_KEY || process.env.GENAI_API_KEY || 'not-needed'
}

function baseUrl() {
  if (process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL) {
    return process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL.replace(/\/+$/, '')
  }
  const backend = (process.env.GENAI_BACKEND || 'ollama').toLowerCase()
  if (backend === 'openai') return 'https://api.openai.com/v1'
  if (backend === 'mlx') return (process.env.MLX_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '')
  if (backend === 'ollama') return (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '') + '/v1'
  return 'http://localhost:8080'
}

function chosenBackend() {
  return (process.env.GENAI_BACKEND || 'ollama').toLowerCase()
}

function isOpenAiBackend() {
  return chosenBackend() !== 'opencode'
}

function isOllamaBackend() {
  return chosenBackend() === 'ollama' && !process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL
}

function visionBaseUrl() {
  return (process.env.AVE_VISION_BASE_URL || '').replace(/\/+$/, '')
}

const timeoutMs = () => Number(process.env.GENAI_TIMEOUT_MS) || 30 * 60 * 1000

/** Where a request would go, and under which model name. */
function target(model, hasImages) {
  const vision = Boolean(visionBaseUrl()) && hasImages
  return {
    vision,
    url: vision ? visionBaseUrl() : baseUrl(),
    model: vision ? process.env.AVE_VISION_MODEL || model : model,
  }
}

/**
 * Whether this model, asked in text (or with frames), is someone else's. The
 * opencode server is always treated so: it passes the prompt on to whichever
 * provider the model names, which cannot be checked from here.
 */
export function isHostedModel(model, { images = false } = {}) {
  return !isOpenAiBackend() || isHosted(target(model, images))
}

/** A line the server's job record shows as the run's progress. */
export function progress(text) {
  process.stderr.write(`[progress] ${text}\n`)
}

/** The request as debug logs it: a frame is a megabyte of base64 nobody reads. */
function withoutImages(body) {
  return {
    ...body,
    messages: body.messages.map((m) =>
      Array.isArray(m.content)
        ? {
            ...m,
            content: m.content.map((p) =>
              p.type === 'image_url' ? { type: 'image_url', chars: p.image_url.url.length } : p,
            ),
          }
        : m,
    ),
  }
}

function client(url = baseUrl()) {
  return new OpenAI({
    baseURL: url,
    apiKey: apiKey(),
    // A non-streamed call sends nothing until it has finished, which can outlast
    // the SDK's 10 minutes on a long prompt.
    timeout: timeoutMs(),
    // A local server keeps working on a request the client gave up on, so a
    // retry only queues behind it.
    maxRetries: chosenBackend() === 'openai' ? 2 : 0,
  })
}

/** mlx_lm.server rejects image parts with this; say what to do about it instead. */
function explainTextOnly(err, url) {
  if (!/Only 'text' content type/.test(err?.message ?? '')) return err
  return new Error(
    `the model server at ${url} cannot read images (mlx_lm.server is text-only). ` +
      'Run src/server/scripts/vision-server.sh in its place, or beside it with AVE_VISION_PORT=8081 and AVE_VISION_BASE_URL=http://localhost:8081',
  )
}

function extractJson(text) {
  if (text == null || text === '') {
    throw new Error('model returned an empty response')
  }
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {}
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/)
  if (fence) {
    try {
      return JSON.parse(fence[1].trim())
    } catch {}
  }
  const block = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/)
  if (block) {
    try {
      return JSON.parse(block[1])
    } catch {}
  }
  throw new Error(`model returned non-JSON content: ${trimmed.slice(0, 800)}`)
}

function normalizeMessages(messages) {
  return messages.map((m) => {
    if (Array.isArray(m.images) && m.images.length) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...m.images.map((img) => ({
            type: 'image_url',
            image_url: { url: img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}` },
          })),
        ],
      }
    }
    return { role: m.role, content: m.content }
  })
}

export async function listModels({ signal } = {}) {
  if (!isOpenAiBackend()) return opencode.listModels({ signal })
  try {
    const list = await client().models.list({ signal })
    return list.data.map((m) => m.id)
  } catch {
    return []
  }
}

/**
 * One model call. Streamed, so the time limit is on silence rather than on the
 * whole reply: at 8 tokens/s a long plan legitimately takes over half an hour.
 * Tool calls stay whole, since the agent needs them assembled.
 */
async function complete(api, body, { signal, label }) {
  if (body.tools) {
    const completion = await api.chat.completions.create(body, { signal })
    return completion.choices?.[0]?.message
  }

  progress(label)
  const idle = new AbortController()
  const limit = timeoutMs()
  let timer
  const touch = () => {
    clearTimeout(timer)
    timer = setTimeout(() => idle.abort(), limit)
  }
  touch()

  let content = ''
  let reasoning = ''
  let tokens = 0
  try {
    const stream = await api.chat.completions.create(
      { ...body, stream: true },
      { signal: signal ? AbortSignal.any([signal, idle.signal]) : idle.signal },
    )
    for await (const chunk of stream) {
      touch()
      const delta = chunk.choices?.[0]?.delta
      content += delta?.content ?? ''
      reasoning += delta?.reasoning ?? delta?.reasoning_content ?? ''
      tokens += 1
      if (tokens % 100 === 0) progress(`${label}: ${tokens} tokens so far`)
    }
    // The SDK's stream ends quietly on an abort instead of throwing.
    signal?.throwIfAborted()
    idle.signal.throwIfAborted()
  } catch (err) {
    if (idle.signal.aborted) throw new Error(`the model sent nothing for ${Math.round(limit / 60000)} minutes`)
    throw err
  } finally {
    clearTimeout(timer)
  }
  return { content, reasoning }
}

const JSON_ONLY =
  'You have no tools and cannot open files or look anything up: everything you need is above. ' +
  'Reply with only the JSON object, starting with { and ending with }, and no prose before or after it.'

/** A call that may carry project data: transcripts, frames, names, tool results. */
export async function chat(request) {
  const images = request.messages.some((m) => m.images?.length)
  if (isHostedModel(request.model, { images })) {
    throw new Error(
      'this model is hosted, so ave sends it only the subtitles of the timeline. This step needs a local model.',
    )
  }
  return send(request)
}

/**
 * The one call a hosted model gets. The messages are built here from exactly
 * these three strings, so nothing else about the project can ride along.
 */
export function chatTranscriptOnly({ model, instructions, transcript, request, schema, signal, label }) {
  return send({
    model,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: `Subtitles of the timeline (.srt):\n${transcript}\nRequest: ${request}` },
    ],
    schema,
    signal,
    label,
  })
}

async function send({
  model,
  messages,
  schema,
  temperature = 0.2,
  tools,
  toolChoice,
  signal,
  label = 'Asking the model',
}) {
  if (!isOpenAiBackend()) {
    if (tools) throw new Error('the opencode backend does not support tool calling')
    return opencode.chat({ model, messages, schema, signal })
  }

  const hasImages = messages.some((m) => m.images?.length)
  const { vision, url, model: name } = target(model, hasImages)
  const api = client(url)

  const body = {
    model: name,
    messages: normalizeMessages(messages),
    temperature,
    stream: false,
  }
  // mlx_lm.server stops at 512 tokens unless asked for more, and a thinking
  // model (Qwen3.8) spends that on its reasoning and returns no answer.
  if (vision || chosenBackend() === 'mlx') body.max_tokens = Number(process.env.GENAI_MAX_TOKENS) || 16384

  // Ollama's OpenAI-compatible endpoint sometimes emits reasoning text when
  // response_format is set, so for Ollama we rely on strong prompt instructions
  // and parse the JSON ourselves.
  //
  // mlx_vlm's JSON mode is the same trap on a long text prompt: a thinking model
  // answers {} or writes its reasoning into a string ({"": "I need to think..."}).
  // Labelling frames is a short answer and comes back fine, so it keeps JSON mode.
  const mlxPlanning = chosenBackend() === 'mlx' && !hasImages
  const useResponseFormat = schema && !isOllamaBackend() && !mlxPlanning
  if (useResponseFormat) {
    body.response_format = { type: 'json_object' }
  } else if (schema && !tools?.length) {
    // Without JSON mode the prompt is all the model goes on, and a model tuned
    // for agents answers a planning request with "let me look at the files" and
    // a made-up tool call. Say plainly that there are no tools and only JSON.
    const last = body.messages.findLastIndex((m) => m.role === 'user' && typeof m.content === 'string')
    if (last >= 0) {
      body.messages[last] = { ...body.messages[last], content: `${body.messages[last].content}\n\n${JSON_ONLY}` }
    }
  }

  if (tools?.length) {
    body.tools = tools
    if (toolChoice) body.tool_choice = toolChoice
  }

  if (debug()) {
    console.error(
      '[backend] request:',
      JSON.stringify({ url: `${url}/chat/completions`, body: withoutImages(body) }, null, 2),
    )
  }

  const message = await complete(api, body, { signal, label }).catch((err) => {
    throw explainTextOnly(err, url)
  })
  if (!message) throw new Error('model returned an empty message')

  if (message.tool_calls?.length) {
    return {
      role: 'assistant',
      content: message.content || '',
      tool_calls: message.tool_calls.map((tc) => ({
        id: tc.id,
        type: tc.type,
        function: { name: tc.function.name, arguments: tc.function.arguments },
      })),
    }
  }

  let content = message.content ?? ''
  if (!content && (message.reasoning || message.reasoning_content)) {
    content = String(message.reasoning ?? message.reasoning_content ?? '')
  }

  if (debug()) console.error('[backend] reply:', content)

  if (!schema) return content

  try {
    const parsed = extractJson(content)
    // Valid JSON is not yet an answer: JSON mode can produce it with nothing in it.
    const missing = (schema.required ?? []).filter((field) => !(field in parsed))
    if (missing.length) throw new Error(`model reply is missing ${missing.join(', ')}`)
    return parsed
  } catch (err) {
    // Retry once with a direct reminder for non-JSON / reasoning responses.
    const retryBody = { ...body }
    retryBody.messages = [
      ...retryBody.messages,
      { role: 'assistant', content },
      {
        role: 'user',
        content:
          'That response was empty or not valid JSON. Return ONLY the requested JSON object, with all its fields, and nothing else.',
      },
    ]
    if (retryBody.response_format) delete retryBody.response_format

    if (debug()) {
      console.error(
        '[backend] retry request:',
        JSON.stringify({ url: `${url}/chat/completions`, body: withoutImages(retryBody) }, null, 2),
      )
    }
    const retry = await complete(api, retryBody, { signal, label: `${label}, second try` })
    if (debug()) console.error('[backend] retry reply:', retry?.content)
    return extractJson(retry?.content ?? '')
  }
}
