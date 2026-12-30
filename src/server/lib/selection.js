// Outline what was tapped or circled on a frame. The work is scripts/outline.py, a
// segmentation model on this machine; this runs it and hands back the outline.

import { execFile } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/outline.py')

/** Long enough for the model's first download and a slow machine. */
const TIMEOUT_MS = 180_000

/** `{ outline }` after one tap or circled area at second `t` of `input`. */
export async function selectArea(input, { t, add, point, loop, outline }, { signal } = {}) {
  const prompt = JSON.stringify({ add, point, loop, outline })
  try {
    const { stdout } = await run('python3', [SCRIPT, '--input', input, '--time', String(t), '--prompt', prompt], {
      signal,
      timeout: TIMEOUT_MS,
    })
    return JSON.parse(stdout)
  } catch (e) {
    throw new Error(
      String(e.stderr || e.message)
        .trim()
        .split('\n')
        .at(-1),
      { cause: e },
    )
  }
}
