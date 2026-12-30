import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gradeCube, gradePixel, normalizeColor, resolveGrade, sampleCube, COLOR_KEYS } from './grade.js'
import { normalizeFilters, clipFiltersMlt } from './clip-filters.js'
import { parseCube } from './hdr-preview.js'
import { resolveLut } from './luts.js'

const near = (a, b, eps = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) < eps)
const LUT = 'basics/cinematic.cube'

test('untouched sliders leave every pixel alone', () => {
  for (const px of [
    [0, 0, 0],
    [1, 1, 1],
    [0.2, 0.5, 0.8],
  ])
    assert.ok(near(gradePixel(...px, null), px))
})

test('every slider keeps greys in order at both ends of its range', () => {
  for (const key of COLOR_KEYS) {
    for (const value of [-100, 100]) {
      let last = -1
      for (let i = 0; i <= 64; i++) {
        const [r] = gradePixel(i / 64, i / 64, i / 64, { [key]: value })
        assert.ok(r >= last - 1e-9, `${key} ${value} folds back at ${i}/64`)
        last = r
      }
    }
  }
})

test('saturation -100 is grey and the LUT strength is a straight mix', () => {
  const [r, g, b] = gradePixel(0.9, 0.3, 0.1, { saturation: -100 })
  assert.ok(Math.abs(r - g) < 1e-9 && Math.abs(g - b) < 1e-9)
  const lut = parseCube(readFileSync(resolveLut(LUT), 'utf-8'))
  const px = [0.3, 0.5, 0.7]
  const full = gradePixel(...px, null, lut, 100)
  assert.ok(near(full, sampleCube(lut, ...px)))
  assert.ok(
    near(
      gradePixel(...px, null, lut, 50),
      px.map((v, i) => (v + full[i]) / 2),
    ),
  )
})

test('sliders are clamped, rounded and dropped when at rest', () => {
  assert.deepEqual(normalizeColor({ exposure: 250, tint: 0, contrast: '-12.4', other: 5 }), {
    exposure: 100,
    contrast: -12,
  })
  assert.equal(normalizeColor({ exposure: 0 }), null)
  assert.deepEqual(normalizeFilters([{ type: 'color' }, { type: 'color', shadows: 10 }]), [
    { id: 'filter-0', type: 'color', shadows: 10 },
  ])
  assert.equal(normalizeFilters([{ type: 'lut', lut: LUT, strength: 40 }])[0].strength, 40)
})

test('a plain LUT keeps its own file; sliders and strength bake one cube', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ave-grade-'))
  try {
    const crop = { type: 'crop', aspectRatio: '1:1' }
    assert.deepEqual(resolveGrade(dir, [{ type: 'lut', lut: LUT }, crop]), [
      crop,
      { type: 'lut', lut: LUT, file: resolveLut(LUT) },
    ])
    // A file path sent in the request is never used.
    assert.deepEqual(resolveGrade(dir, [{ type: 'lut', lut: 'nope.cube', file: '/etc/passwd' }]), [])
    assert.deepEqual(resolveGrade(dir, [{ type: 'lut', lut: LUT, strength: 0 }]), [])

    const [graded] = resolveGrade(dir, [
      { type: 'lut', lut: LUT, strength: 60 },
      { type: 'color', exposure: 20 },
    ])
    assert.equal(graded.type, 'lut')
    assert.ok(graded.file.startsWith(path.join(dir, '.ave', 'grades')) && existsSync(graded.file))
    assert.equal(
      resolveGrade(dir, [
        { type: 'lut', lut: LUT, strength: 60 },
        { type: 'color', exposure: 20 },
      ])[0].file,
      graded.file,
    )
    assert.notEqual(resolveGrade(dir, [{ type: 'color', exposure: 21 }])[0].file, graded.file)
    assert.ok(clipFiltersMlt([graded]).join('\n').includes(graded.file))

    const written = parseCube(readFileSync(graded.file, 'utf-8'))
    const lut = parseCube(readFileSync(resolveLut(LUT), 'utf-8'))
    const expected = gradeCube({ exposure: 20 }, lut, 60, written.size)
    assert.ok(written.data.every((v, i) => Math.abs(v - expected.data[i]) < 1e-5))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
