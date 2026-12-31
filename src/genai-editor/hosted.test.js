// What a hosted model is sent. The model name ends in "-cloud", which makes it
// hosted even on the test server's loopback address.

import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isHosted } from './locality.js'

const root = mkdtempSync(path.join(os.tmpdir(), 'ave-hosted-'))
process.env.AVE_PROJECTS_DIR = root
process.env.AVE_WRITE = 'file'

const { chat } = await import('./backend.js')
const { cutMain, keptSpans, placeMain, runHosted } = await import('./hosted.js')

let reply = ''
let requests = []
const server = http.createServer((req, res) => {
  let data = ''
  req.on('data', (c) => (data += c))
  req.on('end', () => {
    requests.push(data)
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
})

const project = 'secretproject'
const dir = path.join(root, project)
const timeline = {
  clips: [
    { id: 'a', source: 'secretfile.mp4', inTime: 10, outTime: 20, label: 'secretlabel' },
    { id: 'b', source: 'secretfile.mp4', inTime: 30, outTime: 40, track: 1, assembledInTime: 2, assembledOutTime: 12 },
  ],
  textOverlays: [{ id: 't', text: 'secretoverlay', inTime: 0, outTime: 2 }],
  audioClips: [],
}

test.before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  process.env.GENAI_BACKEND = 'mlx'
  process.env.AVE_OPENAI_COMPATIBLE_API_BASE_URL = `http://127.0.0.1:${server.address().port}`
  mkdirSync(path.join(dir, 'public'), { recursive: true })
  writeFileSync(
    path.join(dir, 'public', 'secretfile.subtitle.srt'),
    '1\n00:00:11,000 --> 00:00:12,000\nhello\n\n2\n00:00:15,000 --> 00:00:16,000\nworld\n\n3\n00:00:50,000 --> 00:00:51,000\nsecretoffcut\n',
  )
})
test.after(() => {
  server.close()
  rmSync(root, { recursive: true, force: true })
})
test.beforeEach(() => {
  requests = []
  writeFileSync(path.join(dir, 'ave.json'), JSON.stringify(timeline))
})

const saved = () => JSON.parse(readFileSync(path.join(dir, 'ave.json'), 'utf-8'))

test('only addresses that are visibly your own are local', () => {
  for (const url of [
    'http://localhost:11434/v1',
    'http://127.0.0.1:8080',
    'http://[::1]:8080',
    'http://192.168.1.4:8080',
    'http://100.101.2.3:8080',
    'http://host.docker.internal:11434/v1',
    'http://ollama:11434/v1',
    'http://ollama.ave.svc.cluster.local/v1',
    'http://studio.local:8080',
  ])
    assert.equal(isHosted({ url, model: 'qwen3.8:27b' }), false, url)
  for (const url of [
    'https://api.openai.com/v1',
    'http://8.8.8.8/v1',
    'https://10.example.com/v1',
    'https://localhost.example.com/v1',
    'http://[2606:4700::1111]/v1',
    'not a url',
  ])
    assert.equal(isHosted({ url, model: 'qwen3.8:27b' }), true, url)
  assert.equal(isHosted({ url: 'http://localhost:11434/v1', model: 'gpt-oss:120b-cloud' }), true)
})

test('a server you name is local', () => {
  process.env.AVE_LOCAL_MODEL_HOSTS = 'models.example.com'
  assert.equal(isHosted({ url: 'https://models.example.com/v1' }), false)
  delete process.env.AVE_LOCAL_MODEL_HOSTS
})

test('any other call to a hosted model is refused before it is sent', async () => {
  await assert.rejects(chat({ model: 'm-cloud', messages: [{ role: 'user', content: 'x' }] }), /hosted/)
  assert.equal(requests.length, 0)
})

test('a change sends the subtitles and the request, and nothing else of the project', async () => {
  reply = JSON.stringify({ intent: 'change', summary: 'Kept hello.', keep: [{ inTime: 1, outTime: 2 }] })
  const out = await runHosted(project, 'keep the greeting', { model: 'm-cloud' })
  assert.equal(requests.length, 1)
  const [, user] = JSON.parse(requests[0]).messages
  // The subtitles and the request, then only the backend's fixed line about JSON.
  const asked =
    'Subtitles of the timeline (.srt):\n1\n00:00:01,000 --> 00:00:02,000\nhello\n\n2\n00:00:05,000 --> 00:00:06,000\nworld\n\nRequest: keep the greeting'
  assert.equal(user.content.slice(0, asked.length), asked)
  assert.match(user.content.slice(asked.length), /^\n\nYou have no tools [^\n]+$/)
  assert.doesNotMatch(requests[0], /secret/)
  assert.equal(out.kind, 'change')
  // Reaching the first line takes the second before it too; the layer is kept.
  assert.deepEqual(
    saved().clips.map((c) => [c.source, c.inTime, c.outTime, c.track ?? 0]),
    [
      ['secretfile.mp4', 10, 12, 0],
      ['secretfile.mp4', 30, 40, 1],
    ],
  )
})

test('a question changes nothing', async () => {
  reply = JSON.stringify({ intent: 'question', answer: 'A greeting.' })
  const out = await runHosted(project, 'what is said?', { model: 'm-cloud' })
  assert.equal(out.answer, 'A greeting.')
  assert.deepEqual(saved().clips, timeline.clips)
})

test('a timeline with no subtitles sends nothing', async () => {
  writeFileSync(path.join(dir, 'ave.json'), JSON.stringify({ clips: [] }))
  const out = await runHosted(project, 'cut it', { model: 'm-cloud' })
  assert.match(out.answer, /only the subtitles/)
  assert.equal(requests.length, 0)
})

test('spans are mapped through trims, speed and gaps', () => {
  const placed = placeMain([
    { id: 'a', source: 's', inTime: 0, outTime: 10, speed: 2 },
    { id: 'b', source: 's', inTime: 20, outTime: 24, gapBefore: 1 },
  ])
  assert.deepEqual(
    cutMain(placed, [[4, 8]], 0).map((c) => [c.inTime, c.outTime, c.gapBefore]),
    [
      [8, 10, undefined],
      [20, 22, 1],
    ],
  )
  assert.deepEqual(keptSpans([{ inTime: 0, outTime: 8 }], { lines: [], total: 10, maxSeconds: 3 }), [[0, 3]])
})
