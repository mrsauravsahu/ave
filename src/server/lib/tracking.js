// Follow a boxed area through a video. The work is scripts/track.py (OpenCV); this
// runs it niced and hands back what it prints.

import { spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../scripts/track.py')

/**
 * Track `seeds` ([{ t, x, y, w, h }], the box in fractions of the picture) over
 * the seconds `start`..`end` of `input`. Resolves to
 * `{ start, fps, boxes: [[x, y, w, h, found], ...] }`, one box per frame.
 */
export function trackArea(input, { start, end, seeds }, { onProgress, signal } = {}) {
  const args = [
    '-n',
    '15',
    'python3',
    SCRIPT,
    '--input',
    input,
    '--start',
    String(start),
    '--end',
    String(end),
    '--seeds',
    JSON.stringify(seeds),
  ]
  return new Promise((resolve, reject) => {
    const proc = spawn('nice', args, { stdio: ['ignore', 'pipe', 'pipe'], signal })
    let track = null
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr = (stderr + d).slice(-2000)
    })
    createInterface({ input: proc.stdout }).on('line', (line) => {
      const message = JSON.parse(line)
      if (message.boxes) track = message
      else onProgress?.(message.progress)
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0 && track) resolve(track)
      else reject(new Error(stderr.trim().split('\n').at(-1) || `tracking exited with ${code}`))
    })
  })
}
