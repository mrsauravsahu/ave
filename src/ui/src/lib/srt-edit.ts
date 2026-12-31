// Editing a transcript as raw .srt text: find and replace that reads across blocks
// (a word-level transcript has one word per block, so "gen ai" is two of them), a check
// before saving, and carrying an edit's own changes over when a word's time moves.

export interface SrtBlock {
  /** Seconds. NaN when the time line cannot be read. */
  start: number
  end: number
  text: string
  /** Where the block's text, and the whole block, sit in the document. */
  textFrom: number
  textTo: number
  from: number
  /** Line number of the time line, from 1. */
  line: number
}

const TIME = /^\s*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*$/
const seconds = (h: string, m: string, s: string, ms: string) =>
  Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000

/** The blocks of an .srt document, in the order they are written. */
export function srtBlocks(doc: string): SrtBlock[] {
  const lines: { text: string; at: number }[] = []
  let at = 0
  for (const text of doc.split('\n')) {
    lines.push({ text, at })
    at += text.length + 1
  }
  const out: SrtBlock[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].text.includes('-->')) continue
    const m = TIME.exec(lines[i].text.replace('\r', ''))
    let last = i
    while (last + 1 < lines.length && lines[last + 1].text.trim() && !lines[last + 1].text.includes('-->')) last++
    const numbered = i > 0 && /^\s*\d+\s*$/.test(lines[i - 1].text)
    const textFrom = last > i ? lines[i + 1].at : lines[i].at + lines[i].text.length
    const textTo = last > i ? lines[last].at + lines[last].text.length : textFrom
    out.push({
      start: m ? seconds(m[1], m[2], m[3], m[4]) : NaN,
      end: m ? seconds(m[5], m[6], m[7], m[8]) : NaN,
      text: doc.slice(textFrom, textTo),
      textFrom,
      textTo,
      from: lines[numbered ? i - 1 : i].at,
      line: i + 1,
    })
    i = last
  }
  return out
}

const stamp = (t: number) => {
  const ms = Math.round(t * 1000)
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
}

/** The document again from its blocks: numbered in order, blocks with no text left out. */
export function buildSrt(blocks: Pick<SrtBlock, 'start' | 'end' | 'text'>[]): string {
  return blocks
    .filter((b) => b.text.trim())
    .map((b, i) => `${i + 1}\n${stamp(b.start)} --> ${stamp(b.end)}\n${b.text.trim()}\n`)
    .join('\n')
}

/**
 * The timeline's subtitle lines as an .srt for the video rendered from `from` to `to`:
 * timed from its first frame, with a line across either end cut to fit.
 */
export function timelineSrt(
  lines: { startAssembled: number; endAssembled: number; text: string }[],
  from: number,
  to: number,
): string {
  return buildSrt(
    lines
      .map((l) => ({
        start: Math.max(l.startAssembled, from) - from,
        end: Math.min(l.endAssembled, to) - from,
        text: l.text,
      }))
      .filter((l) => l.end - l.start > 0.001)
      .sort((a, b) => a.start - b.start),
  )
}

/**
 * Transcripts made before 2026-12-28 wrote a time just under a whole second one second
 * late (116.9999 as 1:57,999), which shows as a word ending before it starts. Those starts,
 * and the end of the word before, go back to where they were.
 */
export function repairTimes<T extends Pick<SrtBlock, 'start' | 'end'>>(blocks: T[]): T[] {
  const out = [...blocks]
  const r3 = (t: number) => Math.round(t * 1000) / 1000
  out.forEach((b, i) => {
    if (!(b.end < b.start) || Math.round(b.start * 1000) % 1000 !== 999 || b.end < b.start - 0.9995) return
    const start = r3(b.start - 0.999)
    const prev = out[i - 1]
    if (prev && Math.abs(prev.end - b.start) < 0.0015 && prev.start <= start) out[i - 1] = { ...prev, end: start }
    out[i] = { ...b, start }
  })
  return out
}

/** What stops the document from being saved, by line; empty when it is fine. */
export function srtProblems(doc: string): { line: number; message: string }[] {
  const blocks = srtBlocks(doc)
  const out: { line: number; message: string }[] = []
  repairTimes(blocks).forEach((b) => {
    if (Number.isNaN(b.start))
      out.push({ line: b.line, message: 'this time is not written like 00:00:01,500 --> 00:00:02,000' })
    else if (b.end < b.start) out.push({ line: b.line, message: 'this ends before it starts' })
  })
  // Text outside every block would be lost on saving.
  const lines = doc.split('\n')
  let at = 0
  lines.forEach((text, i) => {
    const pos = at
    at += text.length + 1
    if (!text.trim() || text.includes('-->')) return
    if (blocks.some((b) => pos >= b.from && pos < Math.max(b.textTo, b.from + 1))) return
    if (/^\s*\d+\s*$/.test(text)) return
    out.push({ line: i + 1, message: 'this text has no time above it' })
  })
  return out.sort((a, b) => a.line - b.line)
}

export interface FindOptions {
  matchCase?: boolean
  wholeWord?: boolean
}

function pattern(query: string, { matchCase = false, wholeWord = true }: FindOptions): RegExp | null {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!words.length) return null
  const body = words.join('\\s+')
  return new RegExp(wholeWord ? `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])` : body, `gu${matchCase ? '' : 'i'}`)
}

export interface SrtMatch {
  /** First and last block it covers, and where it begins and ends in their texts. */
  first: number
  last: number
  a: number
  b: number
  /** The same, in the document. */
  from: number
  to: number
}

/** Every place the words are said, read as running text from one block to the next. */
export function findInSrt(blocks: SrtBlock[], query: string, opts: FindOptions = {}): SrtMatch[] {
  const re = pattern(query, opts)
  if (!re) return []
  const starts: number[] = []
  let joined = ''
  for (const b of blocks) {
    starts.push(joined.length)
    joined += `${b.text} `
  }
  const out: SrtMatch[] = []
  let k = 0
  for (const m of joined.matchAll(re)) {
    const end = m.index + m[0].length
    while (k + 1 < starts.length && starts[k + 1] <= m.index) k++
    let last = k
    while (last + 1 < starts.length && starts[last + 1] < end) last++
    const a = m.index - starts[k],
      b = end - starts[last]
    out.push({ first: k, last, a, b, from: blocks[k].textFrom + a, to: blocks[last].textFrom + b })
  }
  return out
}

/**
 * Replace matches with `text`. Within a block only the words change. Across blocks, as
 * many new words as blocks take one each and keep their times; otherwise the blocks
 * become one, from the first's start to the last's end. An empty text removes the words.
 */
export function replaceInSrt(
  blocks: SrtBlock[],
  matches: SrtMatch[],
  text: string,
): Pick<SrtBlock, 'start' | 'end' | 'text'>[] {
  const out: (Pick<SrtBlock, 'start' | 'end' | 'text'> | null)[] = blocks.map(({ start, end, text }) => ({
    start,
    end,
    text,
  }))
  const words = text.trim().split(/\s+/).filter(Boolean)
  // From the end, so the places found stay true for the ones before.
  for (const m of [...matches].reverse()) {
    const head = out[m.first]!,
      tail = out[m.last]!
    const before = head.text.slice(0, m.a),
      after = tail.text.slice(m.b)
    if (m.first === m.last) {
      head.text = before + text.trim() + after
      continue
    }
    const count = m.last - m.first + 1
    if (words.length === count) {
      for (let i = m.first; i <= m.last; i++) out[i]!.text = words[i - m.first]
      head.text = before + head.text
      tail.text += after
    } else {
      head.text = before + text.trim() + after
      head.end = tail.end
      for (let i = m.first + 1; i <= m.last; i++) out[i] = null
    }
  }
  return out
    .filter((b) => b !== null)
    .map((b) => ({ ...b, text: b.text.replace(/[ \t]{2,}/g, ' ').trim() }))
    .filter((b) => b.text)
}

/** The same replacement on one line of text (a reworded line, a word on S2). */
export function replaceText(line: string, query: string, text: string, opts: FindOptions = {}): string {
  const re = pattern(query, opts)
  return re ? line.replace(re, () => text.trim()).trim() : line
}

/**
 * An edit keys its changes to a line by the line's start in ms. When a save moved some
 * starts, old key -> new key for the lines that are still the same ones: those between
 * two unmoved lines, when as many are there after as before.
 */
export function movedKeys(before: { start: number }[], after: { start: number }[]): Map<string, string> {
  const key = (b: { start: number }) => String(Math.round(b.start * 1000))
  const a = before.map(key),
    b = after.map(key)
  const inB = new Map(b.map((k, i) => [k, i]))
  const moved = new Map<string, string>()
  let i = 0,
    j = 0
  const pair = (toI: number, toJ: number) => {
    if (toI - i === toJ - j) for (let n = 0; n < toI - i; n++) moved.set(a[i + n], b[j + n])
  }
  a.forEach((k, at) => {
    const to = inB.get(k)
    if (to === undefined || to < j) return
    pair(at, to)
    i = at + 1
    j = to + 1
  })
  pair(a.length, b.length)
  return moved
}
