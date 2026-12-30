import test from 'node:test'
import assert from 'node:assert/strict'
import { aiEnabled, requireAi } from './features.js'

test('the AI features are off unless AVE_AI_FEATURES turns them on', () => {
  const was = process.env.AVE_AI_FEATURES
  const ask = () => {
    let status = null
    let passed = false
    const res = {
      status(s) {
        status = s
        return this
      },
      json() {},
    }
    requireAi({}, res, () => {
      passed = true
    })
    return { status, passed }
  }
  try {
    delete process.env.AVE_AI_FEATURES
    assert.equal(aiEnabled(), false)
    assert.deepEqual(ask(), { status: 404, passed: false })
    process.env.AVE_AI_FEATURES = '0'
    assert.equal(aiEnabled(), false)
    process.env.AVE_AI_FEATURES = '1'
    assert.equal(aiEnabled(), true)
    assert.deepEqual(ask(), { status: null, passed: true })
  } finally {
    if (was === undefined) delete process.env.AVE_AI_FEATURES
    else process.env.AVE_AI_FEATURES = was
  }
})
