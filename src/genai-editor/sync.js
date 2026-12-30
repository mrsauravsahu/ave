// Compute a time offset between two sources so a screencast and a camera
// recording can be aligned automatically.
//
// Methods, in order of preference:
//   1. Embedded creation_time metadata in the video stream.
//   2. Original filename timestamps (e.g. "2026-10-25 16-54-40.webm").
//   3. File-system birth time (a coarse fallback).
//
// Offset means: sourceB starts `offset` seconds after sourceA.
// A negative offset means sourceB started first.

import { execFile } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { originalName, probeDuration, projectDir } from './projects.js'

const execFileP = promisify(execFile)

const FILENAME_TS_RE = /(\d{4})[-_ ]?(\d{2})[-_ ]?(\d{2})[-_ ](\d{2})[-_ ]?(\d{2})[-_ ]?(\d{2})/

function filenameTimestamp(name) {
  const m = name.match(FILENAME_TS_RE)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}`)
  if (Number.isNaN(date.getTime())) return null
  return date.getTime()
}

async function probeCreationTime(file) {
  try {
    const { stdout } = await execFileP('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'stream_tags=creation_time:format_tags=creation_time',
      '-of',
      'json',
      file,
    ])
    const parsed = JSON.parse(stdout)
    for (const stream of parsed.streams ?? []) {
      if (stream.tags?.creation_time) return new Date(stream.tags.creation_time).getTime()
    }
    if (parsed.format?.tags?.creation_time) return new Date(parsed.format.tags.creation_time).getTime()
  } catch {
    // ignore
  }
  return null
}

function birthTime(file) {
  try {
    return statSync(file).birthtimeMs || null
  } catch {
    return null
  }
}

async function sourceStartMs(project, source) {
  const file = path.join(projectDir(project), 'public', source)
  const methods = []
  const duration = await probeDuration(file)

  const creation = await probeCreationTime(file)
  if (creation) {
    methods.push({ method: 'metadata_creation_time', ms: creation })
    // Many cameras stamp creation_time when the file is closed, i.e. at the
    // END of the recording. Offered as a candidate; computeSyncOffset picks it
    // when it is the reading under which the two recordings overlap.
    if (duration) methods.push({ method: 'metadata_creation_time_as_end', ms: creation - duration * 1000 })
  }

  const name = originalName(project, source)
  const nameTs = filenameTimestamp(name)
  if (nameTs) methods.push({ method: 'filename_timestamp', ms: nameTs })

  const birth = birthTime(file)
  if (birth) methods.push({ method: 'file_birth_time', ms: birth })

  // Prefer filename timestamps for local recordings because phone metadata is
  // often UTC and the user expects the wall-clock time shown in the filename.
  const preferred = methods.find((m) => m.method === 'filename_timestamp') || methods[0]
  return { methods, preferred, duration }
}

const overlapOf = (a, b, aDur, bDur) => Math.max(0, Math.min(a + aDur * 1000, b + bDur * 1000) - Math.max(a, b)) / 1000

/**
 * Compute how far ahead sourceB starts relative to sourceA.
 * Returns { offsetSeconds, sourceA, sourceB, methodsA, methodsB }.
 */
export async function computeSyncOffset(project, sourceA, sourceB) {
  const a = await sourceStartMs(project, sourceA)
  const b = await sourceStartMs(project, sourceB)
  if (!a.preferred || !b.preferred) {
    throw new Error(`Could not determine start time for ${!a.preferred ? sourceA : sourceB}`)
  }
  // Two sources handed over together were almost always recorded together
  // (camera + screen). When the preferred readings put them end to end, try
  // the other readings (a camera's creation_time as its end) and take the pair
  // that overlaps most. Verified on a webcam + screencast pair where
  // creation_time-as-start gave no overlap and creation_time-as-end matched
  // the screen to the speech.
  let pickA = a.preferred,
    pickB = b.preferred
  if (a.duration && b.duration && !overlapOf(pickA.ms, pickB.ms, a.duration, b.duration)) {
    let best = 0
    for (const ma of a.methods) {
      if (ma.method === 'file_birth_time') continue
      for (const mb of b.methods) {
        if (mb.method === 'file_birth_time') continue
        const o = overlapOf(ma.ms, mb.ms, a.duration, b.duration)
        if (o > best) {
          best = o
          pickA = ma
          pickB = mb
        }
      }
    }
  }
  return {
    offsetSeconds: Math.round(((pickB.ms - pickA.ms) / 1000) * 1000) / 1000,
    sourceA,
    sourceB,
    methodA: pickA.method,
    methodB: pickB.method,
    methodsA: a.methods,
    methodsB: b.methods,
  }
}

/**
 * Build an overlay plan for a screencast over a camera source.
 * Returns { screenOffset, overlapStart, overlapEnd, note }.
 * If there is no overlap, the note explains that the screencast is a separate
// segment and should be used as B-roll or placed before/after the camera.
 */
export async function overlayPlan(project, screenSource, cameraSource) {
  const { offsetSeconds } = await computeSyncOffset(project, cameraSource, screenSource)
  // offsetSeconds = screenStart - cameraStart
  const screenDuration = await probeDuration(path.join(projectDir(project), 'public', screenSource))
  const cameraDuration = await probeDuration(path.join(projectDir(project), 'public', cameraSource))

  // Overlap interval in camera time: screen is visible from -offset to -offset+screenDuration.
  const overlapStart = Math.max(0, -offsetSeconds)
  const overlapEnd = Math.min(cameraDuration ?? Infinity, -offsetSeconds + (screenDuration ?? 0))
  const overlap = overlapEnd > overlapStart ? overlapEnd - overlapStart : 0

  let note
  if (overlap > 0) {
    note = `Screen recording starts ${Math.abs(offsetSeconds).toFixed(1)}s ${offsetSeconds > 0 ? 'after' : 'before'} the camera. They overlap for ${overlap.toFixed(1)}s.`
  } else {
    note = `No overlap: the screen recording starts ${Math.abs(offsetSeconds).toFixed(1)}s ${offsetSeconds > 0 ? 'after the camera ends' : 'before the camera starts'}. Use it as B-roll or place it as a separate segment.`
  }

  return {
    screenOffset: offsetSeconds,
    overlapStart,
    overlapEnd,
    overlap,
    note,
  }
}
