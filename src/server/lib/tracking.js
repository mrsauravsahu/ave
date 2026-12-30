// Follow a boxed area through a video. The work is scripts/track.py (OpenCV); this
// runs it niced and hands back what it prints.

import { spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts')

/**
 * Run a script that prints {"progress": 0..1} lines and then its result, a line
 * holding `result`. Resolves to that line.
 */
function runScript(name, args, { result, input, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    const command = ['-n', '15', 'python3', path.join(scripts, name), ...args]
    const proc = spawn('nice', command, { stdio: ['pipe', 'pipe', 'pipe'], signal })
    let done = null
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr = (stderr + d).slice(-2000)
    })
    createInterface({ input: proc.stdout }).on('line', (line) => {
      const message = JSON.parse(line)
      if (result in message) done = message
      else onProgress?.(message.progress)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0 && done) resolve(done)
      else reject(new Error(stderr.trim().split('\n').at(-1) || `${name} exited with ${code}`))
    })
    // A script that dies early closes its end: the exit code above says why.
    proc.stdin.on('error', () => {})
    proc.stdin.end(input)
  })
}

/**
 * Track `seeds` ([{ t, x, y, w, h }], the box in fractions of the picture) over
 * the seconds `start`..`end` of `input`. Resolves to
 * `{ start, fps, boxes: [[x, y, w, h, found], ...] }`, one box per frame.
 */
export function trackArea(input, { start, end, seeds }, options = {}) {
  const args = ['--input', input, '--start', String(start), '--end', String(end), '--seeds', JSON.stringify(seeds)]
  return runScript('track.py', args, { ...options, result: 'boxes' })
}

/**
 * Outline the tracked object again on every `every`th frame of `track`, from the
 * `seeds` the user selected. Resolves to more seeds, one for each frame done.
 */
export async function reoutline(input, { track, seeds, end, every }, options = {}) {
  const args = ['--input', input, '--start', String(track.start), '--end', String(end), '--every', String(every)]
  const given = JSON.stringify({ track, seeds })
  const done = await runScript('reoutline.py', args, { ...options, result: 'seeds', input: given })
  return done.seeds
}
