// Blur a tracked area into a copy of a video. The copy stands in for its source
// everywhere (preview, crops, speed, grade, render), so none of those has to know
// about tracking, and what the preview shows is what renders.

import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

const COPY_RE = /\.tracked-[0-9a-f]{8}\.mp4$/
/** Whether `file` is a blurred copy made here, not footage: new drafts leave these out. */
export const isTrackedCopy = (file) => COPY_RE.test(file)

/** The mask is drawn this many times smaller than the picture, which also softens its edge. */
const MASK_SCALE = 4
/** How much the blur reaches past the tracked box, as a fraction of its sides. */
const MARGIN = 0.05

const even = (n) => Math.max(2, Math.floor(n / 2) * 2)

/** The tracked box at `t` seconds, between its two nearest frames. Null outside the track. */
export function boxAt(track, t) {
  const at = (t - track.start) * track.fps
  if (at < -0.5 || at > track.boxes.length - 0.5) return null
  const i = Math.min(Math.max(Math.floor(at), 0), track.boxes.length - 1)
  const a = track.boxes[i]
  const b = track.boxes[Math.min(i + 1, track.boxes.length - 1)]
  const k = Math.min(Math.max(at - i, 0), 1)
  return [0, 1, 2, 3].map((n) => a[n] + (b[n] - a[n]) * k)
}

/**
 * The outline that was selected, carried to where the tracked `box` is at `t`:
 * moved and scaled with it. Each seed's outline holds from its own frame on, the
 * first one also before it. Null where the seed has none.
 */
export function outlineAt(seeds, t, box) {
  const ordered = [...seeds].sort((a, b) => a.t - b.t)
  const seed = ordered.findLast((s) => s.t <= t) ?? ordered[0]
  if (!seed?.outline) return null
  const [x, y, w, h] = box
  const grow = 1 + 2 * MARGIN
  // Where a point of the seed's box lands, pushed out from the middle by the margin.
  const carry = (v, from, size, to, toSize) => to + toSize / 2 + ((v - from) / size - 0.5) * grow * toSize
  return seed.outline.map((ring) =>
    ring.map(([px, py]) => [carry(px, seed.x, seed.w, x, w), carry(py, seed.y, seed.h, y, h)]),
  )
}

/** White inside `rings` (fractions), where a ring within another cuts a hole. */
function fillRings(mask, width, height, rings) {
  for (let row = 0; row < height; row++) {
    const y = (row + 0.5) / height
    const crossings = []
    for (const ring of rings) {
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length]
        if (ay <= y !== by <= y) crossings.push((ax + ((y - ay) / (by - ay)) * (bx - ax)) * width)
      })
    }
    crossings.sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const from = Math.max(Math.round(crossings[i]), 0)
      const to = Math.min(Math.round(crossings[i + 1]), width)
      if (to > from) mask.fill(255, row * width + from, row * width + to)
    }
  }
  return mask
}

/** A grey picture that is white where `box` (fractions), or `outline` when there is one, is to be blurred. */
export function drawMask(width, height, box, shape, outline) {
  const mask = Buffer.alloc(width * height)
  if (!box) return mask
  if (shape === 'outline' && outline) return fillRings(mask, width, height, outline)
  const [x, y, w, h] = box
  const left = (x - w * MARGIN) * width
  const right = (x + w * (1 + MARGIN)) * width
  const top = (y - h * MARGIN) * height
  const bottom = (y + h * (1 + MARGIN)) * height
  const cx = (left + right) / 2
  const cy = (top + bottom) / 2
  for (let row = Math.max(Math.floor(top), 0); row < Math.min(Math.ceil(bottom), height); row++) {
    let half = (right - left) / 2
    if (shape === 'ellipse') half *= Math.sqrt(Math.max(0, 1 - ((row + 0.5 - cy) / ((bottom - top) / 2)) ** 2))
    const from = Math.max(Math.round(cx - half), 0)
    const to = Math.min(Math.round(cx + half), width)
    if (to > from) mask.fill(255, row * width + from, row * width + to)
  }
  return mask
}

/** The upright size, rate, length, depth and colour tags of a video. */
export async function probeVideo(input) {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,pix_fmt,avg_frame_rate,color_range,color_space,color_transfer,color_primaries' +
      ':stream_side_data=rotation:format=duration',
    '-of',
    'json',
    input,
  ])
  const info = JSON.parse(stdout)
  const v = info.streams?.[0]
  if (!v) throw new Error('no video stream')
  const turned = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)) % 180 === 90
  const [num, den] = String(v.avg_frame_rate).split('/').map(Number)
  return {
    width: turned ? v.height : v.width,
    height: turned ? v.width : v.height,
    rate: num && den ? `${num}/${den}` : '30/1',
    fps: num && den ? num / den : 30,
    duration: Number(info.format?.duration) || 0,
    deep: /p1[02]/.test(v.pix_fmt ?? ''),
    colour: {
      color_range: v.color_range,
      colorspace: v.color_space,
      color_trc: v.color_transfer,
      color_primaries: v.color_primaries,
    },
  }
}

/** The ffmpeg arguments for the copy; the mask's frames arrive on stdin. */
export function blurArgs(input, out, video, { sigma, firstFrame, lastFrame, maskWidth, maskHeight }) {
  const { width, height, rate, fps, duration, deep, colour } = video
  const format = deep ? 'yuv420p10le' : 'yuv420p'
  const gray = deep ? 'gray10le' : 'gray'
  const size = `${even(width)}:${even(height)}`
  const half = `${even(width) / 2}:${even(height) / 2}`
  const during = `enable='between(t,${(firstFrame - 0.5) / fps},${(lastFrame + 0.5) / fps})'`
  const graph = [
    // Both streams run at one constant rate, so each frame meets its own mask.
    `[0:v]fps=${rate},scale=${size},format=${format},split[base][copy]`,
    `[copy]gblur=sigma=${sigma}:${during}[soft]`,
    // maskedmerge wants the mask in the picture's format, the same in all three planes.
    `[1:v]tpad=start=${firstFrame}:color=black,scale=${size},format=${gray},split=3[y][u][v]`,
    `[u]scale=${half}[u2]`,
    `[v]scale=${half}[v2]`,
    `[y][u2][v2]mergeplanes=0x001020:${format}[mask]`,
    `[base][soft][mask]maskedmerge[out]`,
  ].join(';')
  const tags = Object.entries(colour).flatMap(([k, v]) => (v && v !== 'unknown' ? [`-${k}`, v] : []))
  return [
    '-v',
    'error',
    '-y',
    '-progress',
    'pipe:1',
    '-nostats',
    '-i',
    input,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'gray',
    '-s',
    `${maskWidth}x${maskHeight}`,
    '-r',
    rate,
    '-i',
    'pipe:0',
    '-filter_complex',
    graph,
    '-map',
    '[out]',
    '-map',
    '0:a:0?',
    '-t',
    String(duration),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '16',
    '-pix_fmt',
    format,
    ...tags,
    '-c:a',
    'aac',
    '-b:a',
    '320k',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    out,
  ]
}

/**
 * Write `out`: `input` with the tracked box blurred for the length of the track.
 * `blur` is 1..100, in px for a picture 1080 on its short side.
 */
export async function blurTrack(
  input,
  out,
  track,
  { blur = 30, shape = 'rect', seeds = [] } = {},
  { onProgress, signal } = {},
) {
  const video = await probeVideo(input)
  const maskWidth = even(video.width / MASK_SCALE)
  const maskHeight = even(video.height / MASK_SCALE)
  const firstFrame = Math.round(track.start * video.fps)
  const count = Math.max(1, Math.round((track.boxes.length / track.fps) * video.fps))
  const sigma = Math.round(blur * (Math.min(video.width, video.height) / 1080) * 100) / 100
  const args = blurArgs(input, out, video, {
    sigma,
    firstFrame,
    lastFrame: firstFrame + count - 1,
    maskWidth,
    maskHeight,
  })

  await new Promise((resolve, reject) => {
    const proc = spawn('nice', ['-n', '15', 'ffmpeg', ...args], { stdio: ['pipe', 'pipe', 'pipe'], signal })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr = (stderr + d).slice(-2000)
    })
    proc.stdout.on('data', (d) => {
      const us = Number(/out_time_us=(\d+)/.exec(String(d))?.[1])
      if (us && video.duration) onProgress?.(Math.min(0.99, us / 1e6 / video.duration))
    })
    proc.on('error', reject)
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim() || `ffmpeg exited ${code}`))))

    // ffmpeg closing early (it failed, or was cancelled) is reported by `close`.
    proc.stdin.on('error', () => {})
    let frame = 0
    const feed = () => {
      // One empty mask after the last: it is what the rest of the video keeps seeing.
      while (frame <= count) {
        const t = (firstFrame + frame) / video.fps
        const box = frame < count ? boxAt(track, t) : null
        const outline = box && shape === 'outline' ? outlineAt(seeds, t + 0.5 / video.fps, box) : null
        frame++
        if (!proc.stdin.write(drawMask(maskWidth, maskHeight, box, shape, outline)))
          return proc.stdin.once('drain', feed)
      }
      proc.stdin.end()
    }
    feed()
  })
}

/** The stretches the tracker knows it lost, as [from, to] seconds of the source. */
export function lostStretches(track) {
  const out = []
  track.boxes.forEach((b, i) => {
    if (b[4]) return
    const from = track.start + i / track.fps
    const to = track.start + (i + 1) / track.fps
    const last = out.at(-1)
    if (last && from - last[1] < 1e-6) last[1] = to
    else out.push([from, to])
  })
  return out.map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100])
}
