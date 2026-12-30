// A startup probe for the model server the genai editor will call.
//
// `/genai` runs src/genai-editor as a fresh CLI process that inherits this
// server's environment, so a model server that is down is not discovered until
// a request has already been made and has already failed. The failure reads as
// a genai bug rather than as "nothing is listening on 8080", which is why this
// says so in the log at startup instead.

import { logger } from './log.js'

const genaiLog = logger('genai')
//
// The URL is resolved the way backend.js resolves it, so the probe and the
// request go to the same place.

/** Where a text request would go. Mirrors backend.js baseUrl(). */
function textBaseUrl() {
  if (process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL) {
    return process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL.replace(/\/+$/, '')
  }
  const backend = (process.env.GENAI_BACKEND || 'ollama').toLowerCase()
  if (backend === 'openai') return 'https://api.openai.com/v1'
  if (backend === 'mlx') return (process.env.MLX_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '')
  if (backend === 'ollama') return (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '') + '/v1'
  return 'http://localhost:8080'
}

/**
 * Where a request carrying frames would go: the separate vision server when one
 * is named, else the same server as the text one. mlx_lm.server rejects image
 * parts, so "the same server" is only right when it is mlx_vlm (src/server/scripts/vision-server.sh).
 */
function visionBaseUrl() {
  const named = (process.env.AVE_VISION_BASE_URL || '').replace(/\/+$/, '')
  return named || textBaseUrl()
}

async function reachable(url, timeoutMs = 2000) {
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const res = await fetch(`${url}/models`, { signal })
    return res.ok ? { ok: true } : { ok: false, status: res.status, why: `HTTP ${res.status}` }
  } catch (err) {
    return { ok: false, why: err.name === 'TimeoutError' ? 'no answer' : err.message }
  }
}

/**
 * Whether the text model server answers, for the UI to hide Start chat when it
 * does not. OpenAI itself is not probed, and a server that asks for a key
 * (401/403) is up.
 */
export async function genaiOnline() {
  const backend = (process.env.GENAI_BACKEND || '').toLowerCase()
  // opencode runs its own model; there is no server here to ask.
  if (backend === 'opencode') return true
  if (backend === 'openai' && !process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL) return true
  const health = await reachable(textBaseUrl())
  return health.ok || health.status === 401 || health.status === 403
}

/**
 * Say in the log which model server genai will reach, and warn when it is not
 * answering. Never throws and never blocks startup: a missing model server is
 * not a reason to refuse to serve the editor, which works without it.
 */
export async function reportGenaiBackend(log = (m) => genaiLog.info(m), warn = (m) => genaiLog.warn(m)) {
  // A remote API is not ours to probe, and a missing key is its own error.
  if ((process.env.GENAI_BACKEND || '').toLowerCase() === 'openai') {
    log('genai: OpenAI')
    return
  }
  const text = textBaseUrl()
  const vision = visionBaseUrl()
  const model = process.env.AVE_GENAI_MODEL || process.env.GENAI_MODEL || 'qwen3.8:27b-mlx'

  const textHealth = await reachable(text)
  if (textHealth.ok) log(`genai: ${model} at ${text}`)
  else
    warn(
      `genai: nothing answering at ${text} (${textHealth.why}) — /genai requests will fail until a model server is up there`,
    )

  if (vision === text) {
    // One server for both. It can only serve --vision if it reads images, which
    // mlx_lm.server does not: src/server/scripts/vision-server.sh serves the same weights
    // through mlx_vlm and does.
    if (textHealth.ok)
      log(
        `genai: --vision will use the same server; it has to read images (src/server/scripts/vision-server.sh), or set AVE_VISION_BASE_URL`,
      )
    return
  }
  const visionHealth = await reachable(vision)
  if (visionHealth.ok) log(`genai: vision at ${vision}`)
  else
    warn(
      `genai: no vision server at ${vision} (${visionHealth.why}) — --vision requests will fail; start src/server/scripts/vision-server.sh`,
    )
}
