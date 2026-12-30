import test from 'node:test'
import assert from 'node:assert/strict'
import { cssWeight, orderFamilies, parseFaces, parseLocalFaces, resolveFontName } from './fonts.js'

test('the fonts in fonts/ come first, and a family in both is listed once', () => {
  assert.deepEqual(orderFamilies(['Zeta', 'Bowlby One'], ['Arial', 'Bowlby One', 'Courier']), [
    'Bowlby One',
    'Zeta',
    'Arial',
    'Courier',
  ])
})

test('fontconfig weights become CSS weights', () => {
  assert.equal(cssWeight('80'), '400')
  assert.equal(cssWeight('200'), '700')
  assert.equal(cssWeight('50'), '300')
  assert.equal(cssWeight('[0 210]'), '100 900')
})

test('faces keep the first family alias and drop files a browser cannot load', () => {
  const faces = parseFaces(
    [
      '/f/Light.otf\tSome Sans,Some Sans Light\t50\t0',
      '/f/BoldItalic.TTF\tSome Sans\t200\t100',
      '/f/Helvetica.ttc\tHelvetica\t80\t0',
      '',
    ].join('\n'),
  )
  assert.deepEqual(faces, [
    { family: 'Some Sans', file: '/f/Light.otf', weight: '300', style: 'normal' },
    { family: 'Some Sans', file: '/f/BoldItalic.TTF', weight: '700', style: 'italic' },
  ])
})

test('a local face is listed by its full name, with its own weight and slant', () => {
  const faces = parseLocalFaces(
    [
      '/f/Bold.otf\tBritti Sans Trial\tBritti Sans Trial Bold\t200\t0',
      '/f/BoldItalic.otf\tBritti Sans Trial,Britti Sans Trial Bold\tBritti Sans Trial Bold Italic\t200\t100',
      // No full name of its own: the family stands in.
      '/f/Plain.ttf\tPlain\t\t80\t0',
      '',
    ].join('\n'),
  )
  assert.deepEqual(faces, [
    { file: '/f/Bold.otf', family: 'Britti Sans Trial', label: 'Britti Sans Trial Bold', weight: '700', italic: false },
    {
      file: '/f/BoldItalic.otf',
      family: 'Britti Sans Trial',
      label: 'Britti Sans Trial Bold Italic',
      weight: '700',
      italic: true,
    },
    { file: '/f/Plain.ttf', family: 'Plain', label: 'Plain', weight: '400', italic: false },
  ])
})

test('a name the fonts dir does not know is a family, and passes through', () => {
  assert.deepEqual(resolveFontName('Arial'), { family: 'Arial', weight: null, italic: false })
})
