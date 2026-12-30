// The setup tasks the server runs on a project folder, each as a process of its
// own (src/server/lib/pipeline.js runStage), so a long one can be killed.
// They print what they do; the server appends it to the project's pipeline.log.

import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const SCRIPTS_DIR = path.resolve(import.meta.dirname, '..', 'server', 'scripts')
const VIDEO_RE = /\.(mp4|mov|avi|mkv|webm)$/i

/** Run a command with its output on ours; throws unless it exits 0. */
function run(bin, args, failure) {
  const { error, status } = spawnSync(bin, args, { stdio: ['ignore', 'inherit', 'inherit'] })
  if (error) throw new Error(`${failure}: ${error.message}`)
  if (status !== 0) throw new Error(`${failure} (${bin} exited ${status})`)
}

/** Copy the template into the project and give it a public/. Never overwrites a file. */
export function createProject(projectPath, templatePath) {
  if (!existsSync(templatePath) || !statSync(templatePath).isDirectory()) {
    throw new Error(`Template directory not found: ${templatePath}`)
  }
  console.log(`Creating project: ${projectPath} from ${templatePath}`)
  mkdirSync(path.join(projectPath, 'public'), { recursive: true })
  // Entry by entry: errorOnExist also refuses a folder that is there, and the
  // project's is, holding pipeline.log.
  for (const entry of readdirSync(templatePath)) {
    cpSync(path.join(templatePath, entry), path.join(projectPath, entry), {
      recursive: true,
      force: false,
      errorOnExist: true,
    })
  }
}

function hasAudioStream(file) {
  const { status, stdout } = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file],
    { encoding: 'utf-8' },
  )
  return status === 0 && stdout.trim() !== ''
}

/**
 * Transcribe videos in the project's public/, all of them when none is named:
 * <base>.wav, then <base>.srt (word JSON) and <base>.subtitle.srt beside each.
 * AVE_SUBTITLE_RANGES reaches the script through the environment.
 */
export function generateSubtitles(projectPath, { files = [], language = '' } = {}) {
  const publicDir = path.join(projectPath, 'public')
  const names = files.length
    ? files.map((f) => path.basename(f))
    : readdirSync(publicDir).filter((f) => VIDEO_RE.test(f))
  const script = path.join(
    SCRIPTS_DIR,
    process.platform === 'darwin' ? 'generate-subtitles.darwin.py' : 'generate-subtitles.py',
  )

  for (const name of names) {
    const video = path.join(publicDir, name)
    const base = path.join(publicDir, path.parse(name).name)
    const wav = `${base}.wav`
    const srt = `${base}.srt`

    if (!hasAudioStream(video)) {
      console.log(`Skipping ${name}: no audio stream`)
      writeFileSync(srt, '')
      continue
    }
    if (existsSync(wav)) {
      console.log(`Using existing audio: ${wav}`)
    } else {
      console.log(`Extracting audio: ${wav}`)
      run('ffmpeg', ['-i', video, wav], `Audio extraction failed for ${video}`)
    }
    console.log(`Generating subtitles: ${srt}${language ? ` (language: ${language})` : ''}`)
    run('python3', [script, wav, srt, ...(language ? [language] : [])], `Subtitle generation failed for ${wav}`)
  }
}
