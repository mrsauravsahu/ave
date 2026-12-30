import { spawn } from 'child_process'
import { mkdirSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CACHE_DIR = path.resolve(__dirname, '..', '.cache', 'videos')

const COLORS = {
  red: 'red',
  green: 'green',
  yellow: 'yellow',
  blue: 'blue',
}

/**
 * Generate a short solid-colour MP4 using ffmpeg. The file is cached under
 * .tests/.cache/videos so repeated test runs do not regenerate it.
 */
export function generateSolidColorVideo(color, durationSeconds = 2, { fps = 30, tone = false } = {}) {
  const colorName = COLORS[color] ?? color
  // A tone gives the clip a sound the render can be checked for.
  const fileName = `${colorName}-${durationSeconds}s${fps === 30 ? '' : `-${fps}fps`}${tone ? '-tone' : ''}.mp4`
  const outputPath = path.join(CACHE_DIR, fileName)

  mkdirSync(CACHE_DIR, { recursive: true })

  return new Promise((resolve, reject) => {
    const args = [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=${colorName}:s=640x480:r=${fps}`,
      '-f',
      'lavfi',
      '-i',
      tone ? 'sine=frequency=440:sample_rate=48000' : 'anullsrc=r=48000:cl=mono',
      '-shortest',
      '-t',
      String(durationSeconds),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outputPath,
    ]

    const proc = spawn('ffmpeg', args)
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) return resolve(outputPath)
      reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`))
    })
  })
}

/**
 * Generate a black-and-white checkerboard MP4 (1280x720, `cell` px squares).
 * A blur shows up on it as grey where the squares used to be sharp, so a test
 * can tell exactly which part of the frame was blurred. Cached like the
 * solid-colour ones.
 */
export function generateCheckerVideo(durationSeconds = 2, { cell = 40 } = {}) {
  const outputPath = path.join(CACHE_DIR, `checker-${cell}px-${durationSeconds}s.mp4`)
  mkdirSync(CACHE_DIR, { recursive: true })
  return new Promise((resolve, reject) => {
    const args = [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=1280x720:r=30,format=gray,geq=lum='if(mod(floor(X/${cell})+floor(Y/${cell})\\,2)\\,255\\,0)',format=yuv420p`,
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=mono',
      '-shortest',
      '-t',
      String(durationSeconds),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      outputPath,
    ]
    const proc = spawn('ffmpeg', args)
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) return resolve(outputPath)
      reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`))
    })
  })
}

/**
 * A 1280x720 source split down the middle: red on the left half, green on the
 * right. A crop shows in it as which colours survive: a crop to the left half
 * is all red, to the right all green. Cached like the others.
 */
export function generateRedGreenVideo(durationSeconds = 4) {
  const outputPath = path.join(CACHE_DIR, `red-green-split-${durationSeconds}s.mp4`)
  mkdirSync(CACHE_DIR, { recursive: true })
  return new Promise((resolve, reject) => {
    const args = [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=green:s=1280x720:r=30,drawbox=x=0:y=0:w=640:h=720:color=red:t=fill',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=48000:cl=mono',
      '-shortest',
      '-t',
      String(durationSeconds),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      outputPath,
    ]
    const proc = spawn('ffmpeg', args)
    let stderr = ''
    proc.stderr.on('data', (d) => {
      stderr += d
    })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) return resolve(outputPath)
      reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`))
    })
  })
}
