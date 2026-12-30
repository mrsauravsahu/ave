import { existsSync, readFileSync } from 'fs'

// SRT read/write, shared by the editor's subtitle remapping and by the
// ingestion import that seeds a project's subtitles from a whisper transcript.

export function srtTimeToSec(ts) {
  const [hms, ms] = ts.trim().split(',')
  const [h, m, s] = hms.split(':').map(Number)
  return h * 3600 + m * 60 + s + Number(ms) / 1000
}

export function secToSrtTime(sec) {
  const ms = Math.round((sec % 1) * 1000)
  const s = Math.floor(sec) % 60
  const m = Math.floor(sec / 60) % 60
  const h = Math.floor(sec / 3600)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
}

/** Parse a .srt file into [{start, end, text}] in seconds. Missing file -> []. */
export function parseSrt(filePath) {
  if (!existsSync(filePath)) return []
  const entries = []
  const blocks = readFileSync(filePath, 'utf-8').replace(/\r\n/g, '\n').trim().split(/\n\n+/)
  for (const block of blocks) {
    const lines = block.trim().split('\n')
    if (lines.length < 3) continue
    const timeLine = lines.find((l) => l.includes('-->'))
    if (!timeLine) continue
    const [startTs, endTs] = timeLine.split('-->').map((s) => s.trim())
    const text = lines
      .slice(lines.indexOf(timeLine) + 1)
      .join('\n')
      .trim()
    if (text) entries.push({ start: srtTimeToSec(startTs), end: srtTimeToSec(endTs), text })
  }
  return entries
}

/** Build an SRT document from [{start, end, text}] in seconds. */
export function buildSrt(entries) {
  return (
    entries.map((e, i) => `${i + 1}\n${secToSrtTime(e.start)} --> ${secToSrtTime(e.end)}\n${e.text}`).join('\n\n') +
    '\n'
  )
}

/**
 * Whisper transcript (normalised by src/server/pipeline/stages/normalize_transcript.py)
 * -> SRT entries. Segment-level, not word-level: the burn-in reads whole lines,
 * and word timings stay available in the transcript itself under __ingestion/.
 */
export function transcriptToSrtEntries(doc) {
  return (doc?.segments ?? [])
    .map((s) => ({ start: s.start, end: s.end, text: (s.text ?? '').trim() }))
    .filter((e) => e.text && e.end > e.start)
}
