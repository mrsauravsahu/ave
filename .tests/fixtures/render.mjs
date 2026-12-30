import { spawn } from 'child_process'
import { readFile } from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'
import { expect } from '@playwright/test'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECTS_DIR = path.resolve(__dirname, '..', '..', 'projects')

/** Upload a video into a project's public/ folder. Returns { filename }. */
export async function uploadVideo(request, projectName, filePath, fileName) {
  const response = await request.post(`/api/projects/${encodeURIComponent(projectName)}/inputs`, {
    multipart: {
      video: { name: fileName, mimeType: 'video/mp4', buffer: await readFile(filePath) },
    },
  })
  expect(response.ok()).toBeTruthy()
  return response.json()
}

/**
 * Render an editor state with melt and wait for it. Returns the output's
 * absolute path. Fails the test with the render log's tail if melt fails.
 */
export async function renderEdit(request, projectName, state, { timeoutMs = 120000 } = {}) {
  const base = `/api/projects/${encodeURIComponent(projectName)}`
  // An upload starts its own pipeline task; a render has to wait for it.
  const deadline = Date.now() + timeoutMs
  while ((await (await request.get(`${base}/status`)).json()).busy) {
    if (Date.now() > deadline) throw new Error('project stayed busy')
    await new Promise((r) => setTimeout(r, 300))
  }
  const res = await request.post(`${base}/editor/render`, { data: state })
  expect(res.ok(), await res.text()).toBeTruthy()
  const { renderId } = await res.json()
  while (Date.now() < deadline) {
    const status = await (await request.get(`${base}/status`)).json()
    const r = status.renders.find((x) => String(x.id) === String(renderId))
    if (!status.busy && r) {
      if (!r.hasOutput) {
        const log = await (await request.get(`${base}/renders/${renderId}/log`)).text()
        throw new Error(`render ${renderId} failed:\n${log.slice(-2000)}`)
      }
      return path.join(PROJECTS_DIR, projectName, 'out', `render-${renderId}.mp4`)
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`render ${renderId} did not finish in ${timeoutMs}ms`)
}

const PALETTE = {
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
  black: [0, 0, 0],
}

function nearest([r, g, b]) {
  let best = null
  let dist = Infinity
  for (const [name, [pr, pg, pb]] of Object.entries(PALETTE)) {
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
    if (d < dist) {
      dist = d
      best = name
    }
  }
  return best
}

/**
 * The colour name under each point, frame by frame. Points are [x, y] in
 * percent of the output frame. Returns one array of names per point, or of
 * [r, g, b] with `raw`.
 */
export function frameColors(file, points, { raw = false } = {}) {
  const W = 64,
    H = 64
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-v',
      'error',
      '-i',
      file,
      '-vf',
      `scale=${W}:${H}:flags=neighbor,format=rgb24`,
      '-f',
      'rawvideo',
      '-',
    ])
    const chunks = []
    let stderr = ''
    proc.stdout.on('data', (d) => chunks.push(d))
    proc.stderr.on('data', (d) => {
      stderr += d
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}: ${stderr}`))
      const buf = Buffer.concat(chunks)
      const size = W * H * 3
      const out = points.map(() => [])
      for (let f = 0; f + size <= buf.length; f += size) {
        points.forEach(([px, py], i) => {
          const x = Math.min(W - 1, Math.floor((px / 100) * W))
          const y = Math.min(H - 1, Math.floor((py / 100) * H))
          const o = f + (y * W + x) * 3
          const rgb = [buf[o], buf[o + 1], buf[o + 2]]
          out[i].push(raw ? rgb : nearest(rgb))
        })
      }
      resolve(out)
    })
  })
}

/** Runs of one colour: [{ color, from, to }] in frame numbers, inclusive. */
export function runs(colors) {
  const out = []
  colors.forEach((c, i) => {
    const last = out.at(-1)
    if (last && last.color === c) last.to = i
    else out.push({ color: c, from: i, to: i })
  })
  return out
}

/** The loudest sample over [from, from + seconds] of a file's audio, in dB (-91 is silence). */
export function peakDb(file, from, seconds) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-v',
      'info',
      '-ss',
      String(from),
      '-t',
      String(seconds),
      '-i',
      file,
      '-vn',
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ])
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d
    })
    proc.on('error', reject)
    proc.on('close', () => {
      const m = stderr.match(/max_volume: (-?[\d.]+) dB/)
      resolve(m ? Number(m[1]) : -91)
    })
  })
}

/** A file's video frame rate as ffprobe reports it, e.g. "30/1". */
export function videoRate(file) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=r_frame_rate',
      '-of',
      'csv=p=0',
      file,
    ])
    let out = ''
    proc.stdout.on('data', (d) => {
      out += d
    })
    proc.on('error', reject)
    proc.on('close', () => resolve(out.trim()))
  })
}

/**
 * One frame of a file as RGB, scaled to `width` (aspect kept). Returns
 * { width, height, data } with 3 bytes per pixel.
 */
export function grabFrame(file, frame, { width = 480 } = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      file,
    ])
    let dims = ''
    proc.stdout.on('data', (d) => {
      dims += d
    })
    proc.on('error', reject)
    proc.on('close', () => {
      const [w, h] = dims.trim().split(',').map(Number)
      const height = Math.round((width * h) / w / 2) * 2
      const ff = spawn('ffmpeg', [
        '-v',
        'error',
        '-i',
        file,
        '-vf',
        `select=eq(n\\,${frame}),scale=${width}:${height}:flags=area,format=rgb24`,
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-',
      ])
      const chunks = []
      let stderr = ''
      ff.stdout.on('data', (d) => chunks.push(d))
      ff.stderr.on('data', (d) => {
        stderr += d
      })
      ff.on('error', reject)
      ff.on('close', (code) => {
        const data = Buffer.concat(chunks)
        if (code !== 0 || data.length < width * height * 3)
          return reject(new Error(`could not read frame ${frame}: ${stderr}`))
        resolve({ width, height, data })
      })
    })
  })
}

/**
 * Pixel statistics of a region of a grabbed frame. `rect` is
 * { x, y, width, height } in percent of the frame. Returns the luma's mean and
 * standard deviation (a sharp checkerboard is ~127, a blurred one far less),
 * and the share of pixels that are near white.
 */
export function regionStats({ width, height, data }, rect) {
  const x0 = Math.floor((rect.x / 100) * width),
    x1 = Math.ceil(((rect.x + rect.width) / 100) * width)
  const y0 = Math.floor((rect.y / 100) * height),
    y1 = Math.ceil(((rect.y + rect.height) / 100) * height)
  let n = 0,
    sum = 0,
    sq = 0,
    white = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const o = (y * width + x) * 3
      const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]
      n++
      sum += l
      sq += l * l
      if (data[o] > 220 && data[o + 1] > 220 && data[o + 2] > 220) white++
    }
  }
  const mean = sum / n
  return { mean, std: Math.sqrt(Math.max(0, sq / n - mean * mean)), white: white / n }
}

/** A file's video size as [width, height]. */
export function videoSize(file) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      file,
    ])
    let out = ''
    proc.stdout.on('data', (d) => {
      out += d
    })
    proc.on('error', reject)
    proc.on('close', () => resolve(out.trim().split(',').map(Number)))
  })
}
