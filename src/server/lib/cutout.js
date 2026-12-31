// A cutout is what the tracker followed through a stretch of footage. It is kept
// as data, and turned into video only for a render: a copy of the clip that is
// see-through apart from that object, which then sits on its own layer.

import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** The mask is drawn this many times smaller than the picture, which also softens its edge. */
const MASK_SCALE = 4
const even = (n) => Math.max(2, Math.floor(n / 2) * 2)

const fileOf = (projDir, id) => path.join(projDir, '.ave', 'tracks', `${id}.json`)

/** Keep `cutout` ({ source, seeds, track }) and return its id: the same data, the same id. */
export function saveCutout(projDir, cutout) {
  const text = JSON.stringify(cutout)
  const id = createHash('sha1').update(text).digest('hex').slice(0, 12)
  mkdirSync(path.dirname(fileOf(projDir, id)), { recursive: true })
  writeFileSync(fileOf(projDir, id), text)
  return id
}

/** The cutout saved as `id`, or null. */
export function readCutout(projDir, id) {
  if (!/^[0-9a-f]{12}$/.test(String(id)) || !existsSync(fileOf(projDir, id))) return null
  return JSON.parse(readFileSync(fileOf(projDir, id), 'utf-8'))
}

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
 * first one also before it.
 */
export function outlineAt(seeds, t, box) {
  const ordered = [...seeds].sort((a, b) => a.t - b.t)
  const seed = ordered.findLast((s) => s.t <= t + 0.001) ?? ordered[0]
  if (!seed?.outline) return []
  const [x, y, w, h] = box
  // Where a point of the seed's box lands: not pushed outwards, so the edge of
  // the object stays the edge of the cutout.
  const carry = (v, from, size, to, toSize) => to + ((v - from) / size) * toSize
  return seed.outline.map((ring) =>
    ring.map(([px, py]) => [carry(px, seed.x, seed.w, x, w), carry(py, seed.y, seed.h, y, h)]),
  )
}

/** A grey picture, white inside `rings` (fractions), where a ring within another cuts a hole. */
export function drawMask(width, height, rings, reach = 0) {
  const mask = Buffer.alloc(width * height)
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
  if (reach > 0) widen(mask, width, height, rings, reach)
  return mask
}

/** Grow the white of `mask` by `reach` px: everything that near the edge of a ring. */
function widen(mask, width, height, rings, reach) {
  const clip = (v, most) => Math.min(Math.max(v, 0), most)
  for (const ring of rings) {
    ring.forEach(([x0, y0], i) => {
      const [x1, y1] = ring[(i + 1) % ring.length]
      const ax = x0 * width
      const ay = y0 * height
      const dx = x1 * width - ax
      const dy = y1 * height - ay
      const length = dx * dx + dy * dy
      const right = clip(Math.ceil(Math.max(ax, ax + dx) + reach), width)
      const bottom = clip(Math.ceil(Math.max(ay, ay + dy) + reach), height)
      for (let row = clip(Math.floor(Math.min(ay, ay + dy) - reach), height); row < bottom; row++) {
        for (let col = clip(Math.floor(Math.min(ax, ax + dx) - reach), width); col < right; col++) {
          const px = col + 0.5 - ax
          const py = row + 0.5 - ay
          // How far along the edge the nearest point of it is.
          const k = length ? clip((px * dx + py * dy) / length, 1) : 0
          if ((px - k * dx) ** 2 + (py - k * dy) ** 2 <= reach * reach) mask[row * width + col] = 255
        }
      }
    })
  }
}

/** The blur's `area`, percent of the followed box's short side, as px of the mask. */
export const reachOf = (area, box, width, height) => ((area ?? 0) / 100) * Math.min(box[2] * width, box[3] * height)

/** The upright size and frame rate of a video. */
export async function probeVideo(input) {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height:stream_side_data=rotation',
    '-of',
    'json',
    input,
  ])
  const v = JSON.parse(stdout).streams?.[0]
  if (!v) throw new Error('no video stream')
  const turned = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)) % 180 === 90
  return { width: turned ? v.height : v.width, height: turned ? v.width : v.height }
}

/**
 * How many of the source's px one effect px is. Effects are px of a frame 1080
 * on its short side, so for a layer they are sized by how far its picture is
 * scaled to cover its box: `on` is that box and the frame's short side.
 */
export function effectScale(video, on) {
  if (!on) return Math.min(video.width, video.height) / 1080
  return on.frame / 1080 / Math.max(on.box.width / video.width, on.box.height / video.height)
}

/** The ffmpeg arguments for a cutout; the mask's frames arrive on stdin. */
export function cutoutArgs(
  input,
  out,
  video,
  { start, length, speed, rate, maskWidth, maskHeight, blur, outline, on },
) {
  const width = even(video.width)
  const height = even(video.height)
  const px = effectScale(video, on)
  const size = `${width}:${height}`
  const soft = blur ? `,gblur=sigma=${Math.round(blur * px * 100) / 100}` : ''
  const graph = [`[0:v]setpts=(PTS-STARTPTS)/${speed},fps=${rate},scale=${size},format=yuv420p${soft}[pic]`]
  if (outline) {
    // The edge: what growing the mask adds to it. One pass grows it by one mask px.
    const grow = Array(Math.max(1, Math.round((outline.width * px) / MASK_SCALE))).fill('dilation')
    graph.push(
      `[1:v]format=gray,split=3[a][b][c]`,
      `[a]${grow.join(',')}[grown]`,
      `[grown][b]blend=all_mode=subtract,scale=${size},format=gray,split[edge][edge2]`,
      `color=c=0x${outline.color}:s=${width}x${height}:r=${rate},format=yuv420p[paint]`,
      `[paint][edge]alphamerge[ink]`,
      `[pic][ink]overlay=shortest=1[inked]`,
      `[c]scale=${size},format=gray[solid]`,
      `[solid][edge2]blend=all_mode=lighten,split[alpha][alpha2]`,
    )
  } else graph.push(`[1:v]scale=${size},format=gray,split[alpha][alpha2]`)
  graph.push(
    // What is see-through is painted black as well: it compresses to almost
    // nothing, and reads as black wherever transparency is not looked at.
    `[alpha2]lut=y='if(gt(val,0),0,255)'[rest]`,
    `color=c=black:s=${width}x${height}:r=${rate},format=yuv420p[black]`,
    `[black][rest]alphamerge[shade]`,
    `[${outline ? 'inked' : 'pic'}][shade]overlay=shortest=1[clean]`,
    `[clean][alpha]alphamerge,format=yuva420p[out]`,
  )
  return [
    '-v',
    'error',
    '-y',
    '-ss',
    String(start),
    '-t',
    String(length),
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
    graph.join(';'),
    '-map',
    '[out]',
    '-c:v',
    'ffv1',
    '-level',
    '3',
    '-f',
    'matroska',
    out,
  ]
}

/**
 * Write `out`: the seconds `start`..`end` of `input`, at `speed` and `rate`
 * ("num/den"), see-through apart from what `cutout` followed.
 */
export async function bakeCutout(
  input,
  out,
  cutout,
  { start, end, speed = 1, rate, blur, area, outline, on },
  { signal } = {},
) {
  const video = await probeVideo(input)
  const maskWidth = even(video.width / MASK_SCALE)
  const maskHeight = even(video.height / MASK_SCALE)
  const [num, den = 1] = String(rate).split('/').map(Number)
  const fps = num / den
  const frames = Math.ceil(((end - start) / speed) * fps) + 1
  const args = cutoutArgs(input, out, video, {
    start,
    length: end - start,
    speed,
    rate,
    maskWidth,
    maskHeight,
    blur,
    outline,
    on,
  })

  await new Promise((resolve, reject) => {
    const proc = spawn('nice', ['-n', '15', 'ffmpeg', ...args], { stdio: ['pipe', 'ignore', 'pipe'], signal })
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr = (stderr + d).slice(-2000)
    })
    proc.on('error', reject)
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim() || `ffmpeg exited ${code}`))))

    // ffmpeg closing early (it has what it needs, or it failed) is reported by `close`.
    proc.stdin.on('error', () => {})
    let frame = 0
    const feed = () => {
      while (frame < frames) {
        const t = start + (frame / fps) * speed
        const box = boxAt(cutout.track, t)
        const rings = box ? outlineAt(cutout.seeds, t + 0.5 / cutout.track.fps, box) : []
        frame++
        const reach = box ? reachOf(area, box, maskWidth, maskHeight) : 0
        if (!proc.stdin.write(drawMask(maskWidth, maskHeight, rings, reach))) return proc.stdin.once('drain', feed)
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
