import assert from 'node:assert/strict'
import test from 'node:test'

import { createEgressGuard, inspectEgress, EGRESS_BLOCKED_CODE } from '../lib/egress.js'

const redactor = {
  scan(text) {
    if (typeof text !== 'string') throw new Error('scan requires a string')
    const hits = []
    if (text.includes('BLOB')) hits.push({ kind: 'BLOB' })
    if (text.includes('PII')) hits.push({ kind: 'EMAIL' })
    return hits
  },
}

const config = {
  egressAllowProviders: [],
  egressAllowModels: [],
  egressMaxChars: 10_000,
  egressMaxNodes: 100,
}

function deps(overrides = {}) {
  return {
    config: { ...config, ...(overrides.config ?? {}) },
    redactor: overrides.redactor === undefined ? redactor : overrides.redactor,
    state: { broken: null },
    audit: { records: [], record(entry) { this.records.push(entry) } },
  }
}

function request(messages, extra = {}) {
  return { provider: 'magpie', model: 'deepseek/deepseek-flash', messages, ...extra }
}

const text = (value) => ({ role: 'user', content: [{ type: 'text', text: value }] })

test('a text-only request passes', () => {
  assert.deepEqual(inspectEgress(request([text('hello')]), deps()), { ok: true })
})

test('image and file blocks are rejected', () => {
  for (const type of ['image', 'file', 'audio', 'video']) {
    const verdict = inspectEgress(request([{ role: 'user', content: [{ type }] }]), deps())
    assert.equal(verdict.ok, false)
    assert.equal(verdict.reason, `MEDIA_${type.toUpperCase()}`)
  }
})

test('PII in message text is rejected', () => {
  const verdict = inspectEgress(request([text('reach me at PII')]), deps())
  assert.equal(verdict.ok, false)
  assert.equal(verdict.reason, 'PII')
})

test('BLOB in tool-call arguments is rejected', () => {
  const verdict = inspectEgress(request([{
    role: 'assistant',
    content: [{ type: 'tool-call', id: 'c1', name: 'write', arguments: '{"data":"BLOB"}' }],
  }]), deps())
  assert.equal(verdict.ok, false)
  assert.equal(verdict.reason, 'BLOB')
})

test('tool-result content is scanned, including its media blocks', () => {
  const pii = inspectEgress(request([{
    role: 'tool',
    content: [{ type: 'tool-result', toolCallId: 'c1', content: [{ type: 'text', text: 'PII' }], isError: false }],
  }]), deps())
  assert.equal(pii.ok, false)
  assert.equal(pii.reason, 'PII')

  const media = inspectEgress(request([{
    role: 'tool',
    content: [{ type: 'tool-result', toolCallId: 'c1', content: [{ type: 'image' }], isError: false }],
  }]), deps())
  assert.equal(media.ok, false)
  assert.equal(media.reason, 'MEDIA_IMAGE')
})

test('tool-registry addition and removal control blocks are metadata, not content', () => {
  const verdict = inspectEgress(request([{
    role: 'developer',
    content: [
      { type: 'tool-addition', toolName: 'team_task_create' },
      { type: 'tool-addition', toolName: 'team_task_list' },
      { type: 'tool-removal', toolName: 'team_task_update' },
    ],
  }]), deps())
  assert.deepEqual(verdict, { ok: true })

  const malformed = inspectEgress(request([{
    role: 'developer',
    content: [{ type: 'tool-addition' }],
  }]), deps())
  assert.equal(malformed.reason, 'MALFORMED_TOOL_CONTROL')
})

test('unknown block types and malformed bodies fail closed', () => {
  assert.equal(inspectEgress(request([{ role: 'user', content: [{ type: 'mystery' }] }]), deps()).reason, 'UNKNOWN_BLOCK')
  assert.equal(inspectEgress(request([{ role: 'user', content: 'PII' }]), deps()).reason, 'PII')
  assert.equal(inspectEgress(request([{ role: 'user', content: [{ type: 'text' }] }]), deps()).reason, 'MALFORMED_TEXT')
  assert.equal(inspectEgress({ provider: 'magpie', model: 'm' }, deps()).reason, 'MALFORMED_MESSAGES')
})

test('BLOB rejection is deferred only for Magpie routes when explicitly enabled', () => {
  const deferred = deps({ config: { deferBlobToMagpie: true } })
  // The mock redactor reports BLOB for this text, like pii-core would for a long token.
  assert.deepEqual(inspectEgress(request([text('BLOB')]), deferred), { ok: true })
  assert.equal(inspectEgress(request([text('BLOB')], { provider: 'other' }), deferred).reason, 'BLOB')
  assert.equal(inspectEgress(request([text('BLOB')]), deps()).reason, 'BLOB')

  // Deferral covers BLOB only; other PII findings still fail closed in mask mode.
  const masked = deps({ config: { deferBlobToMagpie: true, textPolicy: 'mask' } })
  assert.equal(inspectEgress(request([text('BLOB PII')]), masked).reason, 'PII')
})

test('provider and model allowlists are enforced', () => {
  const provider = inspectEgress(request([text('hello')]), deps({ config: { egressAllowProviders: ['other'] } }))
  assert.equal(provider.reason, 'PROVIDER')
  const model = inspectEgress(request([text('hello')]), deps({ config: { egressAllowModels: ['deepseek/*'] } }))
  assert.equal(model.ok, true)
  const wrong = inspectEgress(request([text('hello')]), deps({ config: { egressAllowModels: ['other/*'] } }))
  assert.equal(wrong.reason, 'MODEL')
})

test('character and node budgets reject instead of degrading', () => {
  assert.equal(inspectEgress(request([text('x'.repeat(20))]), deps({ config: { egressMaxChars: 10 } })).reason, 'LIMIT_CHARS')
  const blocks = Array.from({ length: 120 }, () => ({ type: 'text', text: 'x' }))
  assert.equal(inspectEgress(request([{ role: 'user', content: blocks }]), deps({ config: { egressMaxNodes: 20 } })).reason, 'LIMIT_NODES')
})

test('the llm/stream listener returns a terminal error stream before next', async () => {
  let nextCalls = 0
  const audit = { records: [], record(entry) { this.records.push(entry) } }
  const guard = createEgressGuard({ ...deps(), audit })
  const stream = guard(request([text('BLOB')]), () => { nextCalls += 1 })
  assert.equal(nextCalls, 0)
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  assert.equal(chunks.length, 1)
  assert.equal(chunks[0].type, 'finish')
  assert.equal(chunks[0].reason.kind, 'error')
  assert.equal(chunks[0].reason.failure.message, 'privacy-gate: egress blocked (BLOB); an earlier message in this session still holds content the gate cannot mask — start a new session (the log is append-only)')
  assert.equal(chunks[0].reason.failure.code, EGRESS_BLOCKED_CODE)
  assert.equal(audit.records.length, 1)
  assert.equal(audit.records[0].kind, 'egress-blocked')
  assert.equal(JSON.stringify(audit.records[0]).includes('BLOB'), false)
})

test('a media rejection explains that the attachment is already in the log', async () => {
  const guard = createEgressGuard(deps())
  const stream = guard(request([{ role: 'user', content: [{ type: 'image' }] }]), () => {})
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  assert.equal(
    chunks[0].reason.failure.message,
    "privacy-gate: egress blocked (MEDIA_IMAGE); an attachment is already in this session log — a newly attached image is OCR'd locally before it is logged, so start a new session and attach it again",
  )
})

test('the llm/stream listener calls next for an allowed request', () => {
  let nextCalls = 0
  const guard = createEgressGuard(deps())
  const sentinel = { stream: true }
  const out = guard(request([text('hello')]), () => { nextCalls += 1; return sentinel })
  assert.equal(nextCalls, 1)
  assert.equal(out, sentinel)
})

test('an unavailable redactor blocks instead of passing', () => {
  assert.equal(inspectEgress(request([text('hello')]), deps({ redactor: null })).reason, 'REDACTOR_UNAVAILABLE')
  assert.equal(inspectEgress(request([text('hello')]), deps({ config: {}, redactor: null })).reason, 'REDACTOR_UNAVAILABLE')
})

test('reused request messages are inspected only once', () => {
  let scans = 0
  const counting = { scan() { scans += 1; return [] } }
  const guard = createEgressGuard({ ...deps(), redactor: counting })
  const reused = { role: 'user', content: [{ type: 'text', text: 'hello' }] }
  const req = request([reused])
  guard(req, () => {})
  guard(req, () => {})
  assert.equal(scans, 1)
  guard(request([reused, { role: 'user', content: [{ type: 'text', text: 'new' }] }]), () => {})
  assert.equal(scans, 2)
})

test('the terminal error stream carries the stable code', async () => {
  const guard = createEgressGuard(deps())
  const chunks = []
  for await (const chunk of guard(request([text('PII')]), () => {})) chunks.push(chunk)
  assert.equal(chunks[0].reason.failure.code, EGRESS_BLOCKED_CODE)
})


test('filter mode does not reject PII but still rejects BLOB', () => {
  const filterDeps = deps({ config: { textPolicy: 'filter' } })
  assert.equal(inspectEgress(request([text('PII')]), filterDeps).ok, true)
  assert.equal(inspectEgress(request([text('BLOB')]), filterDeps).reason, 'BLOB')
  assert.equal(inspectEgress(request([text('PII')]), deps({ config: { textPolicy: 'mask' } })).reason, 'PII')
})
