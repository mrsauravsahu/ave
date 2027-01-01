import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'

// The media root and the drop are temp dirs, set before the router loads.
const media = mkdtempSync(path.join(os.tmpdir(), 'ave-clips-route-'))
const drop = path.join(media, 'ingestion-drop')
process.env.AVE_MEDIA = media
process.env.AVE_MEDIA_INGESTION_DIR = drop
mkdirSync(drop)

const ID = '01a00000-0000-7000-8000-000000000001'
const file = (p, body, ageSeconds = 3600) => {
  writeFileSync(p, body)
  const at = Date.now() / 1000 - ageSeconds
  utimesSync(p, at, at)
}
mkdirSync(path.join(media, 'sources', ID), { recursive: true })
file(path.join(media, 'sources', ID, 'master.mp4'), 'pool', 7200)
writeFileSync(path.join(media, 'sources', ID, 'source.json'), JSON.stringify({ id: ID, originalName: 'DJI_1.MP4' }))
file(path.join(drop, 'DJI_1.MP4'), 'again')
file(path.join(drop, 'DJI_2.MP4'), 'dropped')
file(path.join(drop, 'DJI_2.WAV'), 'sound')
file(path.join(drop, 'DJI_3.MP4'), 'landing', 0)

const express = (await import('express')).default
const app = express()
app.use(express.json())
app.use('/clips', (await import('./clips.js')).default)
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/clips`
test.after(() => server.close())
const list = async (qs = '') => (await fetch(`${base}${qs}`)).json()

test('dropped footage is listed with the pool, once per clip', async () => {
  const { files, total } = await list()
  assert.equal(total, 3)
  assert.deepEqual(
    files.map((c) => c.name),
    ['DJI_3', 'DJI_2', ID],
  )
  assert.deepEqual(
    files.map((c) => !!c.dropped),
    [true, true, false],
  )
  assert.deepEqual(
    files.map((c) => !!c.copying),
    [true, false, false],
  )
})

test('search and filters cover dropped footage', async () => {
  assert.deepEqual(
    (await list('?q=dji_2')).files.map((c) => c.name),
    ['DJI_2'],
  )
  assert.equal((await list('?filter=edited')).total, 0)
})

test('a dropped clip can be opened and watched, but not changed', async () => {
  const c = await (await fetch(`${base}/DJI_2`)).json()
  assert.equal(c.originalName, 'DJI_2.MP4')
  assert.equal(c.ingested, false)
  assert.equal(await (await fetch(`${base}/DJI_2/content`)).text(), 'dropped')
  assert.equal((await fetch(`${base}/DJI_2`, { method: 'DELETE' })).status, 404)
  assert.equal((await fetch(`${base}/DJI_2/trash`, { method: 'POST' })).status, 404)
  assert.equal((await fetch(`${base}/nope`)).status, 404)
})

test('the file name finds the pool clip once it is ingested', async () => {
  assert.equal((await (await fetch(`${base}/DJI_1`)).json()).name, ID)
  assert.equal(await (await fetch(`${base}/DJI_1/content`)).text(), 'pool')
})

test('the listing sorts before it pages', async () => {
  const { files, total } = await list('?sort=size&order=asc&limit=1')
  assert.equal(total, 3)
  assert.equal(files[0].name, ID)
})
