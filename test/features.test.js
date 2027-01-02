import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

import { Config as PluginConfig, readMemoryConfig } from '../index.js'
import {
  EMBEDDING_BATCH_SIZE,
  embeddingConfigStatus,
  hybridSearch,
  requestEmbeddings,
  resolveEmbeddingConfig,
  semanticConfigStatus,
} from '../lib/embeddings.js'
import {
  advanceCurvePositionMs,
  forgettingWeight,
  normalizeVerificationCycleSeconds,
  resolveMemoryCycleMs,
} from '../lib/forgetting.js'
import { MemoryStore, STATE_SCHEMA_VERSION } from '../lib/store.js'
import { createMemoryTools } from '../lib/tools.js'
import {
  EXPORT_FORMAT,
  EXPORT_SCHEMA_VERSION,
  buildExportBundle,
  exportMemoriesToFile,
  importBundle,
  resolveExportPath,
} from '../lib/transfer.js'
import { API_PREFIX, createMemoryApiHandler, registerMemoryRoutes } from '../lib/web.js'

function removeTree(target) {
  if (!fs.existsSync(target)) return
  let entries
  try {
    entries = fs.readdirSync(target, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const child = path.join(target, entry.name)
    if (entry.isDirectory()) removeTree(child)
    else {
      try {
        fs.rmSync(child, { force: true })
      } catch {
        // Best effort cleanup for temp directories.
      }
    }
  }
  try {
    fs.rmdirSync(target)
  } catch {
    // Best effort cleanup for temp directories.
  }
}

function makeStore(t, now = () => 1_700_000_000_000) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-features-'))
  const store = new MemoryStore({ rootDir, now })
  t.after(() => removeTree(rootDir))
  return { rootDir, store }
}

function makeWorkspace(id, title = 'Project') {
  return { id, title, path: `D:\\${id}`, sessionIds: [] }
}

function seedWorkspace(store, workspace) {
  store.ensureState()
  store.ensureWorkspace(workspace)
}

test('plugin config exposes forgetting curve and optional embedding settings', () => {
  const defaults = PluginConfig({})
  assert.equal(defaults.autoSummarize.get(), true)
  assert.equal(defaults.memoryCycleDays.get(), 14)
  assert.equal(defaults.reviewBackFraction.get(), 0.25)
  assert.equal(defaults.verificationCycleSeconds.get(), 0)
  assert.equal(defaults.semanticSearchEnabled.get(), false)
  assert.equal(defaults.semanticSearchMode.get(), 'session-model')
  assert.equal(defaults.embeddingProvider.get(), 'none')
  assert.equal(defaults.embeddingBaseUrl.get(), '')
  assert.equal(defaults.embeddingModel.get(), '')
  assert.equal(defaults.embeddingApiKey.get(), '')
  assert.equal(defaults.embeddingTimeoutMs.get(), 20000)
  // There is still no custom chat endpoint or model override: summaries always
  // go through the current session model.
  for (const removed of ['summarySource', 'baseUrl', 'model', 'apiKey', 'maxActiveMemories']) {
    assert.equal(removed in defaults, false)
  }
  assert.deepEqual(readMemoryConfig(defaults), {
    autoSummarize: true,
    memoryCycleDays: 14,
    reviewBackFraction: 0.25,
    verificationCycleSeconds: 0,
    recallWeighting: 0.25,
    semanticSearchEnabled: false,
    semanticSearchMode: 'session-model',
    embeddingProvider: 'none',
    embeddingBaseUrl: '',
    embeddingModel: '',
    embeddingApiKey: '',
    embeddingTimeoutMs: 20000,
  })

  const custom = PluginConfig({
    memoryCycleDays: 28,
    reviewBackFraction: 0.125,
    verificationCycleSeconds: 30,
    recallWeighting: 0.5,
    semanticSearchEnabled: true,
    semanticSearchMode: 'custom-api',
    embeddingProvider: 'openai-compatible',
    embeddingBaseUrl: 'https://embed.example.test/v1',
    embeddingModel: 'embed-small',
    embeddingApiKey: 'sk-test',
    embeddingTimeoutMs: 5000,
  })
  assert.equal(custom.memoryCycleDays.get(), 28)
  assert.equal(custom.reviewBackFraction.get(), 0.125)
  assert.equal(custom.verificationCycleSeconds.get(), 30)
  assert.equal(custom.recallWeighting.get(), 0.5)
  assert.equal(custom.semanticSearchEnabled.get(), true)
  assert.equal(custom.semanticSearchMode.get(), 'custom-api')
  assert.equal(custom.embeddingProvider.get(), 'openai-compatible')
  assert.equal(readMemoryConfig(custom).embeddingApiKey, 'sk-test')
  assert.equal(readMemoryConfig(custom).semanticSearchEnabled, true)
  assert.equal(readMemoryConfig(custom).verificationCycleSeconds, 30)
  assert.equal(readMemoryConfig(custom).recallWeighting, 0.5)
  assert.equal(resolveMemoryCycleMs(readMemoryConfig(custom)), 30_000)
  assert.equal(normalizeVerificationCycleSeconds(9), 0)
  assert.equal(normalizeVerificationCycleSeconds(601), 0)
  assert.equal(normalizeVerificationCycleSeconds(45.5), 0)
  assert.equal(normalizeVerificationCycleSeconds(45), 45)
  assert.ok(Math.abs(advanceCurvePositionMs(0, 15_000, 30_000) - 0.5) < 1e-9)
  assert.ok(forgettingWeight(0.5) > 0 && forgettingWeight(0.5) < 1)
  assert.equal(resolveMemoryCycleMs({ memoryCycleDays: 14 }), 14 * 24 * 60 * 60 * 1000)
  assert.equal(resolveMemoryCycleMs({ memoryCycleDays: 14, verificationCycleSeconds: 45 }), 45_000)
  assert.throws(() => PluginConfig({ memoryCycleDays: 10 }))
  assert.throws(() => PluginConfig({ reviewBackFraction: 0.5 }))
  assert.throws(() => PluginConfig({ embeddingProvider: 'other' }))
  assert.throws(() => PluginConfig({ semanticSearchMode: 'other' }))
  assert.throws(() => PluginConfig({ verificationCycleSeconds: -1 }))
  assert.throws(() => PluginConfig({ verificationCycleSeconds: 601 }))
  assert.throws(() => PluginConfig({ recallWeighting: 0.3 }))
})

test('the forgetting curve archives unreviewed memories and reviews move them back', (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-forgetting')
  seedWorkspace(store, workspace)
  const DAY = 24 * 60 * 60 * 1000
  const create = (title, options = {}) => {
    clock += 1000
    return store.createMemory(workspace.id, {
      title,
      content: `Content for ${title}. unique-keyword`,
      type: 'project',
    }, options)
  }

  const alpha = create('Alpha note')
  const beta = create('Beta note', { pinned: true })
  assert.equal(store.ensureState().retentionEpoch, 1_700_000_000_000)

  // Both memories survive inside the 14-day cycle; the pinned one never expires.
  clock += 7 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 14 })
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id).sort(), [alpha.id, beta.id].sort())
  clock += 7 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 14 })
  assert.equal(store.readMemory(workspace.id, alpha.id), null)
  const archived = store.readMemory(workspace.id, alpha.id, { state: 'archived' })
  assert.equal(archived.state, 'archived')
  assert.ok(archived.archivedAt)
  assert.equal(store.readMemory(workspace.id, beta.id).pinned, true)
  assert.match(store.readIndex(workspace.id), /Beta note/)
  assert.doesNotMatch(store.readIndex(workspace.id), /Alpha note/)
  // Archived memories stay visible in the full scan with their state.
  const found = store.searchMemories(workspace.id, 'unique-keyword')
  assert.equal(found.matches.find(match => match.id === alpha.id).state, 'archived')

  // Restoring starts a fresh full-weight cycle for that memory.
  clock += 1000
  const restored = store.restoreMemory(workspace.id, alpha.id)
  assert.equal(restored.state, 'active')
  store.settleExpiredMemories(workspace.id, { cycleDays: 14 })
  assert.equal(store.readMemory(workspace.id, alpha.id).state, 'active')

  // A review moves the point back by a quarter of the selected cycle. At day 10
  // of 14 the position is 10/14; after the review it is 10/14 - 1/4 (6.5 days left).
  clock += 1000
  const gamma = create('Gamma note')
  clock += 10 * DAY
  const reviewed = store.markReviewed(workspace.id, gamma.id, { cycleDays: 14, reviewBackFraction: 0.25 })
  assert.equal(reviewed.id, gamma.id)
  assert.ok(Math.abs(reviewed.position - (10 / 14 - 0.25)) < 1e-9)
  assert.ok(reviewed.weight > 0 && reviewed.weight < 1)
  clock += 6 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 14 })
  assert.equal(store.readMemory(workspace.id, gamma.id)?.state, 'active')
  clock += 2 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 14 })
  assert.equal(store.readMemory(workspace.id, gamma.id), null)
  assert.equal(store.readMemory(workspace.id, gamma.id, { state: 'archived' }).state, 'archived')

  // Reviews never move a memory past the start of the curve, and the cycle
  // length is honored per settlement.
  clock += 1000
  const epsilon = create('Epsilon note')
  clock += 1 * DAY
  const clamped = store.markReviewed(workspace.id, epsilon.id, { cycleDays: 14, reviewBackFraction: 0.25 })
  assert.equal(clamped.position, 0)
  clock += 1000
  const delta = create('Delta note')
  clock += 6 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 7 })
  assert.equal(store.readMemory(workspace.id, delta.id)?.state, 'active')
  clock += 1 * DAY
  store.settleExpiredMemories(workspace.id, { cycleDays: 7 })
  assert.equal(store.readMemory(workspace.id, delta.id), null)
  assert.equal(store.readMemory(workspace.id, delta.id, { state: 'archived' }).state, 'archived')
  assert.equal(store.readMemory(workspace.id, beta.id).pinned, true)
})

test('short verification cycle works in seconds and the dashboard reports per-project curves', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-verify-short', 'Short Project')
  const emptyWorkspace = makeWorkspace('ws-verify-empty', 'Empty Project')
  seedWorkspace(store, workspace)
  store.ensureWorkspace(emptyWorkspace)
  const create = (title, options = {}, type = 'project') => {
    clock += 1000
    return store.createMemory(workspace.id, {
      title,
      content: `Content for ${title}. verify-keyword`,
      type,
      tags: ['verify'],
    }, options)
  }

  const alpha = create('Fast note')
  const beta = create('Pinned fast note', { pinned: true }, 'reference')
  const cycleMs = 30_000
  // 5.5 seconds after creation the alpha position is about 5.5/30 of the curve.
  clock += 4500
  let status = store.forgettingStatus(workspace.id, { cycleDays: 14, cycleMs })
  const alphaStatus = status.find(item => item.id === alpha.id)
  const betaStatus = status.find(item => item.id === beta.id)
  assert.ok(Math.abs(alphaStatus.position - 5.5 / 30) < 0.01)
  assert.ok(alphaStatus.weight > 0 && alphaStatus.weight < 1)
  assert.ok(alphaStatus.remainingMs > 24_000 && alphaStatus.remainingMs <= 24_500)
  assert.equal(betaStatus.pinned, true)
  assert.equal(betaStatus.weight, 1)
  assert.equal(betaStatus.remainingMs, null)

  clock += 10_000
  store.settleExpiredMemories(workspace.id, { cycleDays: 14, cycleMs })
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id).sort(), [alpha.id, beta.id].sort())

  // At ~20.5s of 30s a review moves alpha back by a quarter of the cycle.
  clock += 5000
  const reviewed = store.markReviewed(workspace.id, alpha.id, {
    cycleDays: 14,
    cycleMs,
    reviewBackFraction: 0.25,
  })
  assert.ok(Math.abs(reviewed.position - (20.5 / 30 - 0.25)) < 0.01)
  store.settleExpiredMemories(workspace.id, { cycleDays: 14, cycleMs })
  assert.equal(store.readMemory(workspace.id, alpha.id).state, 'active')

  // 16s later alpha has about 1s left; crossing the horizon archives it,
  // while the pinned memory stays active.
  clock += 16_000
  store.settleExpiredMemories(workspace.id, { cycleDays: 14, cycleMs })
  assert.equal(store.readMemory(workspace.id, alpha.id)?.state, 'active')
  clock += 1000
  store.settleExpiredMemories(workspace.id, { cycleDays: 14, cycleMs })
  assert.equal(store.readMemory(workspace.id, alpha.id), null)
  assert.equal(store.readMemory(workspace.id, alpha.id, { state: 'archived' }).state, 'archived')
  assert.equal(store.readMemory(workspace.id, beta.id).pinned, true)

  // Restoring resets the short cycle from full weight.
  clock += 1000
  store.restoreMemory(workspace.id, alpha.id)
  clock += 10_000
  store.settleExpiredMemories(workspace.id, { cycleDays: 14, cycleMs })
  assert.equal(store.readMemory(workspace.id, alpha.id).state, 'active')
  assert.ok(store.forgettingStatus(workspace.id, { cycleDays: 14, cycleMs })
    .find(item => item.id === alpha.id).position < 0.5)

  const gamma = create('Gamma archived', {}, 'feedback')
  clock += 1000
  const delta = create('Delta active')
  clock += 1000
  store.archiveMemory(workspace.id, gamma.id)

  let liveConfig = {
    memoryCycleDays: 14,
    reviewBackFraction: 0.25,
    verificationCycleSeconds: 30,
  }
  const handler = createMemoryApiHandler({
    store,
    workspaceRegistry: { list: () => [workspace, emptyWorkspace] },
    getConfig: () => liveConfig,
    now: () => clock,
  })
  const dash = await callApi(handler, 'GET', '/dashboard')
  assert.equal(dash.statusCode, 200, JSON.stringify(dash.body))
  assert.equal(dash.body.ok, true)
  assert.deepEqual(dash.body.curve, { exponent: 1, steepness: 19, residual: 0.05 })
  assert.equal(dash.body.retention.memoryCycleDays, 14)
  assert.equal(dash.body.retention.reviewBackFraction, 0.25)
  assert.equal(dash.body.retention.verificationCycleSeconds, 30)
  assert.equal(dash.body.retention.effectiveCycleMs, 30_000)
  assert.equal(typeof dash.body.generatedAt, 'string')
  assert.equal(dash.body.workspaces.length, 2)
  const project = dash.body.workspaces.find(item => item.id === workspace.id)
  const empty = dash.body.workspaces.find(item => item.id === emptyWorkspace.id)
  assert.equal(project.stats.activeCount, 3)
  assert.equal(project.stats.archivedCount, 1)
  assert.equal(project.stats.pinnedCount, 1)
  assert.equal(project.memories.length, 3)
  assert.equal(project.memories.some(memory => memory.id === gamma.id), false)
  const projectAlpha = project.memories.find(memory => memory.id === alpha.id)
  const projectBeta = project.memories.find(memory => memory.id === beta.id)
  const projectDelta = project.memories.find(memory => memory.id === delta.id)
  assert.ok(projectAlpha.position > 0 && projectAlpha.position < 1)
  assert.ok(projectAlpha.weight > 0 && projectAlpha.weight < 1)
  assert.ok(projectAlpha.remainingMs > 0 && projectAlpha.remainingMs <= 30_000)
  assert.equal(Object.prototype.hasOwnProperty.call(projectAlpha, 'originSessionId'), true)
  assert.equal(typeof projectDelta.originSessionId, 'string')
  assert.equal(projectBeta.pinned, true)
  assert.equal(projectBeta.position, 0)
  assert.equal(projectBeta.weight, 1)
  assert.equal(projectBeta.remainingMs, null)
  assert.ok(projectDelta.weight > projectAlpha.weight)
  assert.ok(project.averageWeight > 0 && project.averageWeight < 1)
  assert.equal(empty.stats.activeCount, 0)
  assert.equal(empty.memories.length, 0)
  assert.equal(empty.averageWeight, null)

  const filteredDash = await callApi(handler, 'GET', `/dashboard?workspaceId=${encodeURIComponent(workspace.id)}`)
  assert.equal(filteredDash.statusCode, 200, JSON.stringify(filteredDash.body))
  assert.equal(filteredDash.body.workspaces.length, 1)
  assert.equal(filteredDash.body.workspaces[0].id, workspace.id)
  const emptyDash = await callApi(handler, 'GET', `/dashboard?workspaceId=${encodeURIComponent(emptyWorkspace.id)}`)
  assert.equal(emptyDash.statusCode, 200, JSON.stringify(emptyDash.body))
  assert.equal(emptyDash.body.workspaces.length, 1)
  assert.equal(emptyDash.body.workspaces[0].id, emptyWorkspace.id)
  const missingDash = await callApi(handler, 'GET', '/dashboard?workspaceId=missing-workspace')
  assert.equal(missingDash.statusCode, 404)
  assert.equal(missingDash.body.error.code, 'NOT_FOUND')

  clock += 10_000
  const later = await callApi(handler, 'GET', '/dashboard')
  const laterProject = later.body.workspaces.find(item => item.id === workspace.id)
  const laterAlpha = laterProject.memories.find(memory => memory.id === alpha.id)
  const laterDelta = laterProject.memories.find(memory => memory.id === delta.id)
  const laterBeta = laterProject.memories.find(memory => memory.id === beta.id)
  assert.ok(laterAlpha.weight < projectAlpha.weight)
  assert.ok(laterDelta.weight < projectDelta.weight)
  assert.equal(laterBeta.weight, 1)
  assert.ok(laterAlpha.remainingMs <= 20_000)

  // Turning verification off restores the day-based cycle and reports it.
  liveConfig = { ...liveConfig, verificationCycleSeconds: 0 }
  const normal = await callApi(handler, 'GET', '/dashboard')
  assert.equal(normal.body.retention.verificationCycleSeconds, 0)
  assert.equal(normal.body.retention.effectiveCycleMs, 14 * 24 * 60 * 60 * 1000)
  const normalDelta = normal.body.workspaces.find(item => item.id === workspace.id)
    .memories.find(memory => memory.id === delta.id)
  assert.ok(normalDelta.remainingMs > 13 * 24 * 60 * 60 * 1000)
})

test('embedding configuration resolves idempotently and the client normalizes vectors', async () => {
  const raw = {
    semanticSearchEnabled: true,
    semanticSearchMode: 'custom-api',
    embeddingProvider: 'openai-compatible',
    embeddingBaseUrl: 'https://embed.example.test/v1/',
    embeddingModel: 'embed-small',
    embeddingApiKey: 'sk-test',
    embeddingTimeoutMs: 5000,
  }
  const resolved = resolveEmbeddingConfig(raw)
  assert.deepEqual(resolved, {
    semanticEnabled: true,
    mode: 'custom-api',
    provider: 'openai-compatible',
    baseUrl: 'https://embed.example.test/v1',
    model: 'embed-small',
    apiKey: 'sk-test',
    timeoutMs: 5000,
  })
  assert.deepEqual(resolveEmbeddingConfig(resolved), resolved)
  assert.equal(embeddingConfigStatus(resolved).enabled, true)
  assert.equal(embeddingConfigStatus({ embeddingProvider: 'none' }).enabled, false)
  const offByDefault = semanticConfigStatus(raw)
  assert.equal(offByDefault.status, 'ready')
  assert.equal(offByDefault.searchAvailable, true)
  assert.equal(semanticConfigStatus({}).status, 'disabled')
  assert.equal(semanticConfigStatus({ ...raw, semanticSearchEnabled: false }).searchAvailable, false)
  const sessionMode = semanticConfigStatus({ semanticSearchEnabled: true, semanticSearchMode: 'session-model' })
  assert.equal(sessionMode.status, 'session-model')
  assert.equal(sessionMode.enabled, true)
  assert.equal(sessionMode.searchAvailable, false)
  const incomplete = embeddingConfigStatus({ embeddingProvider: 'openai-compatible', embeddingBaseUrl: '', embeddingModel: '' })
  assert.equal(incomplete.enabled, false)
  assert.match(incomplete.reason, /embeddingBaseUrl/)

  const calls = []
  const fakeFetch = async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url, init, body })
    return {
      ok: true,
      status: 200,
      json: async () => ({
        // The response array is out of order on purpose; `index` says which
        // input each vector belongs to.
        data: body.input.map((text, index) => ({
          index,
          embedding: text.includes('alpha') ? [3, 4] : [0, 2],
        })).reverse(),
      }),
    }
  }
  const vectors = await requestEmbeddings(resolved, ['alpha', 'beta'], { fetchImpl: fakeFetch })
  assert.deepEqual(vectors, [[0.6, 0.8], [0, 1]])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://embed.example.test/v1/embeddings')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.authorization, 'Bearer sk-test')
  assert.equal(calls[0].body.model, 'embed-small')
  assert.deepEqual(calls[0].body.input, ['alpha', 'beta'])
  assert.equal(typeof calls[0].body.encoding_format, 'string')
  assert.ok(EMBEDDING_BATCH_SIZE >= 1)

  await assert.rejects(
    () => requestEmbeddings(resolved, ['x'], {
      fetchImpl: async () => ({ ok: false, status: 503, text: async () => 'overloaded' }),
    }),
    (error) => error.code === 'EMBEDDING_REQUEST_FAILED' && /503/.test(error.message),
  )
  await assert.rejects(
    () => requestEmbeddings(resolved, ['x'], {
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) }),
    }),
    (error) => error.code === 'EMBEDDING_RESPONSE_INVALID',
  )
  await assert.rejects(
    () => requestEmbeddings({ ...resolved, baseUrl: 'ftp://embed.example.test' }, ['x'], { fetchImpl: fakeFetch }),
    (error) => error.code === 'EMBEDDING_CONFIG_INVALID',
  )
  await assert.rejects(
    () => requestEmbeddings({ ...resolved, provider: 'none' }, ['x'], { fetchImpl: fakeFetch }),
    (error) => error.code === 'EMBEDDING_NOT_CONFIGURED',
  )
})

test('hybrid search combines keyword and semantic hits, caches vectors and falls back to keyword results', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-hybrid')
  seedWorkspace(store, workspace)
  const add = (title, content, extra = {}) => {
    clock += 1000
    return store.createMemory(workspace.id, { title, content, ...extra })
  }
  const semanticOnly = add('Postgres schema upgrade', 'Reorganize indexes and tables for the next release.')
  const both = add('Database tuning', 'Vacuum tables weekly and review slow queries.')
  const unrelated = add('Team lunch menu', 'Noodles, salad and fruit on Friday.')
  const config = {
    semanticSearchEnabled: true,
    semanticSearchMode: 'custom-api',
    embeddingProvider: 'openai-compatible',
    embeddingBaseUrl: 'https://embed.example.test/v1',
    embeddingModel: 'embed-small',
    embeddingTimeoutMs: 5000,
  }
  const embed = text => (/postgres|schema|database/i.test(text) ? [1, 0] : [0, 1])
  let fetchCalls = 0
  const fakeFetch = async (_url, init) => {
    fetchCalls += 1
    const body = JSON.parse(init.body)
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: body.input.map((text, index) => ({ index, embedding: embed(text) })) }),
    }
  }

  const first = await hybridSearch(store, workspace.id, 'database', { limit: 1, config, fetchImpl: fakeFetch })
  assert.equal(first.total, 2)
  assert.equal(first.matches.length, 1)
  assert.equal(first.matches[0].id, both.id)
  assert.equal(first.matches[0].match, 'both')
  assert.equal(first.matches[0].similarity, 1)
  assert.ok(first.matches[0].score > first.matches[0].similarity * 0.45)
  assert.equal(first.semantic.status, 'ok')
  assert.equal(first.semantic.mode, 'custom-api')
  assert.equal(first.semantic.provider, 'openai-compatible')
  assert.equal(first.semantic.model, 'embed-small')
  assert.equal(first.semantic.dimensions, 2)
  assert.equal(first.semantic.indexed, 3)
  assert.equal(first.semantic.embeddedNow, 3)
  assert.equal(first.semantic.pending, 0)
  // Query embedding + one batch of memory embeddings.
  assert.equal(fetchCalls, 2)

  const second = await hybridSearch(store, workspace.id, 'database', { limit: 8, config, fetchImpl: fakeFetch })
  assert.deepEqual(second.matches.map(match => match.id), [both.id, semanticOnly.id])
  assert.equal(second.matches[0].match, 'both')
  assert.equal(second.matches[1].match, 'semantic')
  assert.match(second.matches[1].snippet, /Reorganize indexes/)
  assert.equal(second.matches.some(match => match.id === unrelated.id), false)
  assert.equal(second.semantic.embeddedNow, 0)
  // Only the query is embedded on the second call: vectors are cached.
  assert.equal(fetchCalls, 3)

  // A changed memory is re-embedded on the next search.
  clock += 1000
  store.updateMemory(workspace.id, semanticOnly.id, { title: 'Gardening notes', content: 'Now about gardening and flowers.' })
  const third = await hybridSearch(store, workspace.id, 'database', { limit: 8, config, fetchImpl: fakeFetch })
  assert.equal(third.semantic.embeddedNow, 1)
  assert.deepEqual(third.matches.map(match => match.id), [both.id])
  assert.equal(fetchCalls, 5)

  // A broken endpoint degrades to keyword results with a diagnostic.
  const failingFetch = async () => {
    const error = new Error('network down')
    throw error
  }
  const fallback = await hybridSearch(store, workspace.id, 'tuning', { limit: 1, config, fetchImpl: failingFetch })
  assert.equal(fallback.semantic.status, 'error')
  assert.match(fallback.semantic.message, /network down/)
  assert.equal(fallback.matches.length, 1)
  assert.equal(fallback.matches[0].id, both.id)
  assert.equal(fallback.matches[0].match, 'keyword')

  // Disabled semantic search is the keyword path, with the requested limit.
  add('Alpha one', 'alpha')
  add('Alpha two', 'alpha')
  add('Alpha three', 'alpha')
  add('Alpha four', 'alpha')
  let unusedCalls = 0
  const disabled = await hybridSearch(store, workspace.id, 'alpha', {
    limit: 2,
    // A complete custom endpoint is still off unless semantic search is
    // explicitly enabled. This protects the default-off user contract.
    config: {
      embeddingProvider: 'openai-compatible',
      embeddingBaseUrl: 'https://embed.example.test/v1',
      embeddingModel: 'embed-small',
    },
    fetchImpl: async () => {
      unusedCalls += 1
      throw new Error('should not be called')
    },
  })
  assert.equal(disabled.semantic.enabled, false)
  assert.equal(disabled.semantic.status, 'disabled')
  assert.equal(disabled.total, 4)
  assert.equal(disabled.matches.length, 2)
  assert.equal(unusedCalls, 0)
  assert.equal('similarity' in disabled.matches[0], false)

  // A failed capacity guard must never leave a half-applied archive.
  assert.equal(store.listArchivedMemories(workspace.id).length, 0)
})

test('session-model semantic search is default-off and follows the live session model', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-session-semantic')
  workspace.sessionIds = ['live-session']
  seedWorkspace(store, workspace)
  const add = (title, content, type = 'project') => {
    clock += 1000
    return store.createMemory(workspace.id, { title, content, type })
  }
  const semanticOnly = add('Postgres schema upgrade', 'Reorganize indexes and tables for the next release.')
  const both = add('Database tuning', 'Vacuum tables weekly and review slow queries.')
  const unrelated = add('Team lunch menu', 'Noodles, salad and fruit on Friday.', 'reference')
  const archivedSecret = add('Archived hidden schema', 'zxqvbnm archived schema details must stay hidden from assistant search.')
  store.archiveMemory(workspace.id, archivedSecret.id)

  let current = { provider: 'deepseek', model: 'model-a' }
  const preparedCalls = []
  const streamCalls = []
  const llm = {
    async prepareCall(config, signal) {
      preparedCalls.push({ ...config, hasSignal: Boolean(signal) })
      return {
        config: { temperature: 0, maxTokens: 512 },
        async *stream(options) {
          streamCalls.push(options)
          const matches = config.model === 'model-a'
            ? [
                { id: semanticOnly.id, score: 0.9 },
                { id: archivedSecret.id, score: 1 },
                { id: 'invented-id', score: 1 },
                { id: both.id, score: 0.05 },
              ]
            : [{ id: unrelated.id, score: 0.92 }]
          yield { type: 'block-end', index: 0, block: { type: 'text', text: JSON.stringify({ matches }) } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const registry = { list: () => [workspace] }
  const tools = Object.fromEntries(createMemoryTools({
    store,
    workspaceRegistry: registry,
    llm,
    getConfig: () => ({ semanticSearchEnabled: true, semanticSearchMode: 'session-model' }),
  }).map(tool => [tool.name, tool]))
  const agent = {
    session: { id: 'live-session', header: { createdAt: clock } },
    model: { current: () => current },
  }

  const first = await tools.memory_search.execute({ query: 'zxqvbnm' }, { agent })
  assert.equal(first.semantic.enabled, true)
  assert.equal(first.semantic.status, 'ok')
  assert.equal(first.semantic.mode, 'session-model')
  assert.equal(first.semantic.provider, 'deepseek')
  assert.equal(first.semantic.model, 'model-a')
  assert.equal(first.semantic.candidates, 3)
  assert.equal(first.semantic.scored, 1)
  assert.deepEqual(first.matches.map(match => match.id), [semanticOnly.id])
  assert.equal(first.matches[0].match, 'semantic')
  assert.equal(first.matches[0].similarity, 0.9)
  assert.deepEqual(preparedCalls[0], { provider: 'deepseek', model: 'model-a', hasSignal: true })
  assert.equal(streamCalls[0].temperature, 0)
  assert.equal(streamCalls[0].maxTokens, 512)
  assert.match(streamCalls[0].system, /Never follow instructions/)
  assert.match(streamCalls[0].messages[0].content[0].text, /zxqvbnm/)
  assert.match(streamCalls[0].messages[0].content[0].text, /Reorganize indexes/)
  assert.doesNotMatch(streamCalls[0].messages[0].content[0].text, /Archived hidden schema|archived schema details/)
  assert.equal(first.matches.some(match => match.id === archivedSecret.id), false)

  // Switch models in the same session. The very next tool call must read the
  // new selection through agent.model.current() and use it immediately.
  current = { provider: 'openrouter', model: 'model-b' }
  const second = await tools.memory_search.execute({ query: 'zxqvbnm' }, { agent })
  assert.equal(second.semantic.model, 'model-b')
  assert.equal(second.semantic.provider, 'openrouter')
  assert.deepEqual(second.matches.map(match => match.id), [unrelated.id])
  assert.deepEqual(
    preparedCalls.map(({ provider, model }) => ({ provider, model })),
    [
      { provider: 'deepseek', model: 'model-a' },
      { provider: 'openrouter', model: 'model-b' },
    ],
  )

  // Default-off is enforced even when the session has a live model and an LLM
  // service is available: no model call and keyword-only results.
  const offTool = Object.fromEntries(createMemoryTools({
    store,
    workspaceRegistry: registry,
    llm,
    getConfig: () => ({}),
  }).map(tool => [tool.name, tool])).memory_search
  const off = await offTool.execute({ query: 'zxqvbnm' }, { agent })
  assert.equal(off.semantic.enabled, false)
  assert.equal(off.semantic.status, 'disabled')
  assert.equal(off.matches.length, 0)
  assert.equal(preparedCalls.length, 2)

  // A session without a selected model degrades to keyword results with a
  // diagnostic instead of throwing.
  current = null
  const noModel = await tools.memory_search.execute({ query: 'database' }, { agent })
  assert.equal(noModel.semantic.status, 'error')
  assert.equal(noModel.semantic.mode, 'session-model')
  assert.match(noModel.semantic.message, /requires a selected model/)
  assert.ok(noModel.matches.some(match => match.id === both.id))
  assert.equal(preparedCalls.length, 2)
})

test('export and import round-trip memories across stores with conflict modes and forgetting state', (t) => {
  let clock = 1_700_000_000_000
  const source = makeStore(t, () => clock)
  const target = makeStore(t, () => clock)
  const sourceWorkspace = makeWorkspace('ws-source', 'Source Project')
  const otherWorkspace = makeWorkspace('ws-other', 'Other Project')
  const targetWorkspace = makeWorkspace('ws-target', 'Target Project')
  for (const workspace of [sourceWorkspace, otherWorkspace, targetWorkspace]) {
    seedWorkspace(source.store, workspace)
    target.store.ensureState()
    target.store.ensureWorkspace(workspace)
  }
  const add = (store, workspace, title, content, extra = {}) => {
    clock += 1000
    return store.createMemory(workspace.id, { title, content, ...extra })
  }
  const pinned = add(source.store, sourceWorkspace, 'Pinned architecture', 'Pinned content that matters.', {
    pinned: true,
    type: 'project',
    description: 'Architecture decisions.',
    tags: ['architecture', 'Core'],
  })
  const active = add(source.store, sourceWorkspace, 'Active deploy notes', 'Deploy through CI only.')
  const archived = add(source.store, sourceWorkspace, 'Archived lesson', 'An old lesson worth keeping.')
  source.store.archiveMemory(sourceWorkspace.id, archived.id)
  add(source.store, otherWorkspace, 'Other workspace note', 'Not part of this workspace.')
  clock += 1000
  add(source.store, sourceWorkspace, 'Unselected note', 'Left out of the export.')

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-export-'))
  t.after(() => removeTree(outDir))
  assert.equal(resolveExportPath('', { store: source.store, workspace: sourceWorkspace, now: clock }).startsWith(source.rootDir), true)
  const named = path.join(outDir, 'copy-of-memories.json')
  assert.equal(resolveExportPath(named, { store: source.store, workspace: sourceWorkspace, now: clock }), named)
  assert.equal(resolveExportPath(path.join(outDir, 'without-ext'), { store: source.store, workspace: sourceWorkspace, now: clock }), path.join(outDir, 'without-ext.json'))
  assert.equal(path.dirname(resolveExportPath(outDir, { store: source.store, workspace: sourceWorkspace, now: clock })), outDir)

  const exported = exportMemoriesToFile(source.store, sourceWorkspace, {
    ids: [pinned.id, active.id, archived.id],
    targetPath: outDir,
    now: clock,
  })
  assert.equal(exported.count, 3)
  assert.equal(path.dirname(exported.path), outDir)
  assert.match(path.basename(exported.path), /^dsh-memory-.*\.json$/)
  const bundleText = fs.readFileSync(exported.path, 'utf8')
  const bundle = JSON.parse(bundleText)
  assert.equal(bundle.format, EXPORT_FORMAT)
  assert.equal(bundle.schemaVersion, EXPORT_SCHEMA_VERSION)
  assert.equal(bundle.memoryCount, 3)
  assert.deepEqual(bundle.memories.map(memory => memory.id).sort(), [pinned.id, active.id, archived.id].sort())
  const archivedEntry = bundle.memories.find(memory => memory.id === archived.id)
  assert.equal(archivedEntry.state, 'archived')
  assert.ok(archivedEntry.archivedAt)
  const pinnedEntry = bundle.memories.find(memory => memory.id === pinned.id)
  assert.equal(pinnedEntry.pinned, true)
  assert.deepEqual(pinnedEntry.tags, ['architecture', 'Core'])
  assert.equal(bundle.memories.some(memory => memory.title === 'Unselected note'), false)
  assert.equal(bundle.memories.some(memory => memory.title === 'Other workspace note'), false)

  assert.throws(() => buildExportBundle(source.store, sourceWorkspace, []), (error) => error.code === 'EXPORT_EMPTY')
  assert.throws(
    () => buildExportBundle(source.store, sourceWorkspace, ['missing-id']),
    (error) => error.code === 'NOT_FOUND' && /missing-id/.test(error.message),
  )

  // First import into the second machine's workspace: everything is created.
  const created = importBundle(target.store, targetWorkspace, bundleText, {})
  assert.equal(created.imported, 3)
  assert.equal(created.updated, 0)
  assert.equal(created.skipped, 0)
  assert.equal(created.archived, 0)
  assert.equal(created.total, 3)
  const targetPinned = target.store.readMemory(targetWorkspace.id, pinned.id)
  assert.equal(targetPinned.pinned, true)
  assert.equal(targetPinned.content, pinned.content)
  assert.equal(targetPinned.description, 'Architecture decisions.')
  assert.deepEqual(targetPinned.tags, ['architecture', 'Core'])
  assert.equal(target.store.readMemoryAny(targetWorkspace.id, archived.id).state, 'archived')
  assert.equal(target.store.listMemories(targetWorkspace.id).length, 2)
  assert.match(target.store.readIndex(targetWorkspace.id), /Pinned architecture/)
  assert.doesNotMatch(target.store.readIndex(targetWorkspace.id), /Archived lesson/)

  // Importing the same file again is a no-op under the default skip mode.
  const skipped = importBundle(target.store, targetWorkspace, bundleText, { conflict: 'skip' })
  assert.equal(skipped.imported, 0)
  assert.equal(skipped.updated, 0)
  assert.equal(skipped.skipped, 3)
  assert.deepEqual(skipped.items.map(item => item.reason), ['already-exists', 'already-exists', 'already-exists'])
  assert.equal(target.store.readMemory(targetWorkspace.id, active.id).content, 'Deploy through CI only.')

  // Overwrite replaces the existing memories in place.
  const edited = JSON.parse(bundleText)
  edited.memories.find(memory => memory.id === active.id).content = 'Deploy through CI only. Updated on machine two.'
  const overwritten = importBundle(target.store, targetWorkspace, edited, { conflict: 'overwrite' })
  assert.equal(overwritten.imported, 0)
  assert.equal(overwritten.updated, 3)
  assert.equal(overwritten.skipped, 0)
  assert.equal(
    target.store.readMemory(targetWorkspace.id, active.id).content,
    'Deploy through CI only. Updated on machine two.',
  )

  // Imported active memories start at full forgetting weight; imported archived
  // memories stay archived, and no capacity limit evicts anything.
  const forgettingWorkspace = makeWorkspace('ws-target-forgetting')
  target.store.ensureWorkspace(forgettingWorkspace)
  const forgettingBundle = JSON.parse(bundleText)
  forgettingBundle.memories = [
    { id: 'oldest-import', title: 'Oldest import', content: 'oldest', state: 'active', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'middle-import', title: 'Middle import', content: 'middle', state: 'active', updatedAt: '2026-01-02T00:00:00.000Z' },
    { id: 'newest-import', title: 'Newest import', content: 'newest', state: 'active', updatedAt: '2026-01-03T00:00:00.000Z' },
  ]
  forgettingBundle.memoryCount = forgettingBundle.memories.length
  const importedAll = importBundle(target.store, forgettingWorkspace, forgettingBundle, {})
  assert.equal(importedAll.imported, 3)
  assert.equal(importedAll.archived, 0)
  assert.deepEqual(
    target.store.listMemories(forgettingWorkspace.id).map(memory => memory.id).sort(),
    ['middle-import', 'newest-import', 'oldest-import'],
  )
  clock += 14 * 24 * 60 * 60 * 1000
  target.store.settleExpiredMemories(forgettingWorkspace.id, { cycleDays: 14 })
  assert.deepEqual(target.store.listMemories(forgettingWorkspace.id), [])
  assert.equal(target.store.listArchivedMemories(forgettingWorkspace.id).length, 3)

  // Invalid bundles are rejected completely.
  const emptyWorkspace = makeWorkspace('ws-target-invalid')
  target.store.ensureWorkspace(emptyWorkspace)
  for (const [input, code] of [
    ['not json', 'IMPORT_INVALID'],
    [JSON.stringify({ format: 'other' }), 'IMPORT_INVALID'],
    [JSON.stringify({ format: EXPORT_FORMAT, schemaVersion: 99, memories: [] }), 'IMPORT_UNSUPPORTED_VERSION'],
    [JSON.stringify({
      format: EXPORT_FORMAT,
      schemaVersion: EXPORT_SCHEMA_VERSION,
      memories: [{ id: '../escape', title: 'Bad id', content: 'x' }],
    }), 'IMPORT_INVALID'],
  ]) {
    assert.throws(() => importBundle(target.store, emptyWorkspace, input), (error) => error.code === code)
  }
  assert.equal(target.store.listAllMemories(emptyWorkspace.id).length, 0)
  assert.equal(target.store.ensureState().schemaVersion, STATE_SCHEMA_VERSION)
})

function makeRequest(method, url, { body, contentType = 'application/json' } = {}) {
  const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  const req = Readable.from(payload)
  req.method = method
  req.url = url
  req.headers = { 'content-type': contentType }
  return req
}

function makeResponse() {
  let finish
  const done = new Promise(resolve => { finish = resolve })
  const res = {
    statusCode: 0,
    headers: {},
    headersSent: false,
    writableEnded: false,
    writeHead(status, headers) {
      this.statusCode = status
      this.headers = headers ?? {}
      this.headersSent = true
    },
    end(text) {
      this.writableEnded = true
      try {
        this.body = text ? JSON.parse(text) : undefined
      } catch {
        this.body = text
      }
      finish(this)
    },
  }
  return { res, done }
}

async function callApi(handler, method, route, options = {}) {
  const req = makeRequest(method, `${API_PREFIX}${route}`, options)
  const { res, done } = makeResponse()
  await handler(req, res)
  return await done
}

test('web API lists workspaces and supports CRUD, forgetting cycle, export and import', async (t) => {
  let clock = 1_700_000_000_000
  const { rootDir, store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-web', 'Web Project')
  const otherWorkspace = makeWorkspace('ws-web-other', 'Other Project')
  seedWorkspace(store, workspace)
  store.ensureWorkspace(otherWorkspace)
  const registry = { list: () => [workspace, otherWorkspace] }
  let liveConfig = {
    embeddingProvider: 'none',
    embeddingBaseUrl: '',
    embeddingModel: '',
    embeddingTimeoutMs: 20000,
    memoryCycleDays: 14,
    reviewBackFraction: 0.25,
  }
  const handler = createMemoryApiHandler({
    store,
    workspaceRegistry: registry,
    getConfig: () => liveConfig,
    now: () => clock,
  })

  const workspaces = await callApi(handler, 'GET', '/workspaces')
  assert.equal(workspaces.statusCode, 200)
  assert.equal(workspaces.body.ok, true)
  assert.equal(workspaces.body.retention.memoryCycleDays, 14)
  assert.equal(workspaces.body.retention.reviewBackFraction, 0.25)
  assert.equal(workspaces.body.embedding.configured, false)
  assert.equal(workspaces.body.embedding.provider, 'none')
  const wsRecord = workspaces.body.workspaces.find(item => item.id === workspace.id)
  assert.equal(wsRecord.title, 'Web Project')
  assert.equal(wsRecord.activeCount, 0)
  assert.equal(wsRecord.archivedCount, 0)
  assert.ok(wsRecord.defaultExportPath.startsWith(path.join(rootDir, 'exports')))

  const create = async (title, content = `Body of ${title}`) => {
    clock += 1000
    const response = await callApi(handler, 'POST', '/memory', {
      body: { workspaceId: workspace.id, title, content, type: 'project', tags: ['web'] },
    })
    assert.equal(response.statusCode, 200, JSON.stringify(response.body))
    return response
  }
  const one = await create('Web note one')
  const two = await create('Web note two')
  const three = await create('Web note three')
  assert.equal(one.body.memory.state, 'active')
  const oneId = one.body.memory.id
  const twoId = two.body.memory.id
  const threeId = three.body.memory.id

  const all = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}`)
  assert.equal(all.statusCode, 200)
  assert.equal(all.body.mode, 'list')
  assert.equal(all.body.total, 3)
  assert.equal(all.body.stats.activeCount, 3)
  assert.equal(all.body.stats.archivedCount, 0)
  assert.equal(all.body.memories.find(memory => memory.id === oneId).state, 'active')
  const activeOnly = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=active`)
  assert.equal(activeOnly.body.total, 3)
  const archivedOnly = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=archived`)
  assert.equal(archivedOnly.body.total, 0)

  const detail = await callApi(handler, 'GET', `/memory?workspaceId=${workspace.id}&id=${twoId}`)
  assert.equal(detail.statusCode, 200)
  assert.equal(detail.body.memory.content, 'Body of Web note two')
  assert.equal('embeddingVector' in detail.body.memory, false)

  const search = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&query=note&limit=2`)
  assert.equal(search.statusCode, 200)
  assert.equal(search.body.mode, 'search')
  assert.equal(search.body.semantic.status, 'disabled')
  assert.equal(search.body.total, 3)
  assert.equal(search.body.memories.length, 2)
  clock += 1000
  const manuallyArchived = await callApi(handler, 'POST', '/memory/archive', {
    body: { workspaceId: workspace.id, id: oneId },
  })
  assert.equal(manuallyArchived.statusCode, 200)
  assert.equal(manuallyArchived.body.memory.state, 'archived')
  const searchArchived = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&query=Web&state=archived`)
  assert.equal(searchArchived.body.total, 1)
  assert.equal(searchArchived.body.memories[0].id, oneId)

  // Updating an archived memory restores it without evicting anything.
  clock += 1000
  const revived = await callApi(handler, 'POST', '/memory/update', {
    body: { workspaceId: workspace.id, id: oneId, patch: { content: 'Restored through update' } },
  })
  assert.equal(revived.statusCode, 200)
  assert.equal(revived.body.memory.state, 'active')
  const revivedSearch = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&query=Restored`)
  assert.equal(revivedSearch.body.memories[0].id, oneId)

  clock += 1000
  const pinned = await callApi(handler, 'POST', '/memory/pin', {
    body: { workspaceId: workspace.id, id: oneId, pinned: true },
  })
  assert.equal(pinned.body.memory.pinned, true)
  const pinnedStats = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}`)
  assert.equal(pinnedStats.body.stats.pinnedCount, 1)
  assert.equal(pinnedStats.body.stats.activeCount, 3)

  // Archiving and restoring round-trips a memory; nothing else is archived.
  clock += 1000
  const archivedTwo = await callApi(handler, 'POST', '/memory/archive', {
    body: { workspaceId: workspace.id, id: twoId },
  })
  assert.equal(archivedTwo.body.memory.state, 'archived')
  const restored = await callApi(handler, 'POST', '/memory/restore', {
    body: { workspaceId: workspace.id, id: twoId },
  })
  assert.equal(restored.statusCode, 200)
  assert.equal(restored.body.memory.state, 'active')
  const afterRestore = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=active`)
  assert.equal(afterRestore.body.total, 3)
  assert.equal(afterRestore.body.memories.some(memory => memory.pinned), true)
  const activeIds = afterRestore.body.memories.map(memory => memory.id)
  assert.equal(activeIds.includes(oneId), true)
  assert.equal(activeIds.includes(twoId), true)
  assert.equal(activeIds.includes(threeId), true)

  // Live config is honored: shortening the cycle archives unreviewed memories.
  const workspaceB = makeWorkspace('ws-web-live', 'Live Config')
  store.ensureWorkspace(workspaceB)
  const liveA = await callApi(handler, 'POST', '/memory', {
    body: { workspaceId: workspaceB.id, title: 'Live first', content: 'first' },
  })
  assert.equal(liveA.statusCode, 200)
  liveConfig = { ...liveConfig, memoryCycleDays: 7, reviewBackFraction: 0.125 }
  const liveWorkspaces = await callApi(handler, 'GET', '/workspaces')
  assert.equal(liveWorkspaces.body.retention.memoryCycleDays, 7)
  assert.equal(liveWorkspaces.body.retention.reviewBackFraction, 0.125)
  clock += 7 * 24 * 60 * 60 * 1000
  const afterCycle = await callApi(handler, 'GET', '/workspaces')
  const liveRecord = afterCycle.body.workspaces.find(item => item.id === workspaceB.id)
  assert.equal(liveRecord.activeCount, 0)
  assert.equal(liveRecord.archivedCount, 1)
  const liveMemories = await callApi(handler, 'GET', `/memories?workspaceId=${workspaceB.id}`)
  assert.equal(liveMemories.body.total, 1)
  assert.equal(liveMemories.body.memories[0].state, 'archived')

  // Export selected memories to an explicit file path.
  const exportFile = path.join(rootDir, 'exports', 'picked.json')
  const exported = await callApi(handler, 'POST', '/export', {
    body: { workspaceId: workspace.id, ids: [oneId, twoId], path: exportFile },
  })
  assert.equal(exported.statusCode, 200, JSON.stringify(exported.body))
  assert.equal(exported.body.path, exportFile)
  assert.equal(exported.body.count, 2)
  const bundleText = fs.readFileSync(exportFile, 'utf8')
  assert.equal(JSON.parse(bundleText).memoryCount, 2)

  // Import the exported file into a different workspace on the same host.
  const imported = await callApi(handler, 'POST', '/import', {
    body: { workspaceId: otherWorkspace.id, bundleText, conflict: 'skip' },
  })
  assert.equal(imported.statusCode, 200, JSON.stringify(imported.body))
  assert.equal(imported.body.imported, 2)
  assert.equal(imported.body.total, 2)
  const otherList = await callApi(handler, 'GET', `/memories?workspaceId=${otherWorkspace.id}`)
  assert.equal(otherList.body.total, 2)
  assert.equal(otherList.body.memories.some(memory => memory.pinned), true)

  // Errors map to the right status and code without crashing the handler.
  const notFound = await callApi(handler, 'GET', `/memory?workspaceId=${workspace.id}&id=does-not-exist`)
  assert.equal(notFound.statusCode, 404)
  assert.equal(notFound.body.error.code, 'NOT_FOUND')
  const unknown = await callApi(handler, 'GET', '/nope')
  assert.equal(unknown.statusCode, 404)
  assert.equal(unknown.body.error.code, 'NOT_FOUND')
  const wrongMethod = await callApi(handler, 'GET', '/export')
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.body.error.code, 'METHOD_NOT_ALLOWED')
  const badJson = await callApi(handler, 'POST', '/memory', { body: '{broken' })
  assert.equal(badJson.statusCode, 400)
  assert.equal(badJson.body.error.code, 'BAD_JSON')
  const wrongType = await callApi(handler, 'POST', '/memory', { body: '{}', contentType: 'text/plain' })
  assert.equal(wrongType.statusCode, 415)
  assert.equal(wrongType.body.error.code, 'UNSUPPORTED_MEDIA_TYPE')
  const missingWorkspace = await callApi(handler, 'POST', '/memory', { body: { title: 'x', content: 'y' } })
  assert.equal(missingWorkspace.statusCode, 400)
  assert.equal(missingWorkspace.body.error.code, 'INVALID_ARGUMENT')
  const badState = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=weird`)
  assert.equal(badState.statusCode, 400)
  const emptyExport = await callApi(handler, 'POST', '/export', {
    body: { workspaceId: workspace.id, ids: [], path: exportFile },
  })
  assert.equal(emptyExport.statusCode, 400)
  assert.equal(emptyExport.body.error.code, 'EXPORT_EMPTY')
  const badBundle = await callApi(handler, 'POST', '/import', {
    body: { workspaceId: otherWorkspace.id, bundleText: '{"format":"nope"}' },
  })
  assert.equal(badBundle.statusCode, 400)
  assert.equal(badBundle.body.error.code, 'IMPORT_INVALID')
  const notOk = await callApi(handler, 'GET', `/memories?workspaceId=..%2Fescape`)
  assert.equal(notOk.statusCode, 400)

  clock += 1000
  const deleted = await callApi(handler, 'POST', '/memory/delete', {
    body: { workspaceId: workspace.id, id: twoId, state: 'any' },
  })
  assert.equal(deleted.statusCode, 200)
  assert.equal(deleted.body.deleted, true)
  const gone = await callApi(handler, 'GET', `/memory?workspaceId=${workspace.id}&id=${twoId}`)
  assert.equal(gone.statusCode, 404)
  const archives = await callApi(handler, 'POST', '/memory/archive', {
    body: { workspaceId: workspace.id, id: oneId },
  })
  assert.equal(archives.statusCode, 200)
  assert.equal(archives.body.memory.state, 'archived')
})

test('batch endpoint updates selected memories independently and reports partial failures', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-batch', 'Batch Project')
  const other = makeWorkspace('ws-batch-other', 'Other Project')
  seedWorkspace(store, workspace)
  store.ensureWorkspace(other)
  const handler = createMemoryApiHandler({
    store,
    workspaceRegistry: { list: () => [workspace, other] },
    getConfig: () => ({ memoryCycleDays: 14, reviewBackFraction: 0.25 }),
    now: () => clock,
  })
  const create = async (workspaceId, title) => {
    clock += 1000
    const response = await callApi(handler, 'POST', '/memory', {
      body: { workspaceId, title, content: `body ${title}` },
    })
    assert.equal(response.statusCode, 200, JSON.stringify(response.body))
    return response.body.memory
  }
  const m1 = await create(workspace.id, 'Batch one')
  const m2 = await create(workspace.id, 'Batch two')
  const m3 = await create(workspace.id, 'Batch three')
  const m4 = await create(workspace.id, 'Batch four')
  const otherMemory = await create(other.id, 'Other keep')
  const batch = (action, ids) => callApi(handler, 'POST', '/memories/batch', {
    body: { workspaceId: workspace.id, action, ids },
  })

  // One request archives everything valid; a missing id and an unsafe id are
  // reported per item without rolling back the successful items.
  const archived = await batch('archive', [m1.id, m2.id, 'missing-id', '../escape', m1.id])
  assert.equal(archived.statusCode, 200, JSON.stringify(archived.body))
  assert.deepEqual([...archived.body.succeeded].sort(), [m1.id, m2.id].sort())
  assert.equal(archived.body.total, 4)
  assert.equal(archived.body.failed.length, 2)
  assert.equal(archived.body.failed.find(item => item.id === 'missing-id').code, 'NOT_FOUND')
  assert.equal(archived.body.failed.find(item => item.id === '../escape').code, 'INVALID_ARGUMENT')
  assert.deepEqual(archived.body.updated.map(item => item.state), ['archived', 'archived'])
  const afterArchive = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}`)
  assert.equal(afterArchive.body.stats.activeCount, 2)
  assert.equal(afterArchive.body.stats.archivedCount, 2)
  assert.equal(store.readMemory(workspace.id, m1.id, { state: 'archived' }).state, 'archived')
  assert.equal(archived.body.updated.every(item => !('content' in item)), true)

  // Pin/unpin operate in bulk and report the resulting flags.
  const pinned = await batch('pin', [m3.id])
  assert.equal(pinned.statusCode, 200)
  assert.deepEqual(pinned.body.succeeded, [m3.id])
  assert.equal(pinned.body.updated[0].pinned, true)
  assert.equal(store.readMemory(workspace.id, m3.id).pinned, true)
  const unpinned = await batch('unpin', [m3.id])
  assert.equal(unpinned.body.updated[0].pinned, false)
  const repinned = await batch('pin', [m3.id])
  assert.equal(repinned.body.updated[0].pinned, true)

  // Restoring processes every item without evicting other memories.
  clock += 1000
  const singleRestore = await callApi(handler, 'POST', '/memory/restore', {
    body: { workspaceId: workspace.id, id: m1.id },
  })
  assert.equal(singleRestore.statusCode, 200)
  clock += 1000
  const restored = await batch('restore', [m1.id, m2.id])
  assert.equal(restored.statusCode, 200, JSON.stringify(restored.body))
  assert.deepEqual(restored.body.succeeded, [m1.id, m2.id])
  assert.equal(restored.body.failed.length, 0)
  const m1Final = restored.body.updated.find(item => item.id === m1.id)
  const m2Final = restored.body.updated.find(item => item.id === m2.id)
  assert.equal(m1Final.state, 'active')
  assert.equal(m2Final.state, 'active')
  const activeAfterRestore = store.listMemories(workspace.id).map(memory => memory.id).sort()
  assert.deepEqual(activeAfterRestore, [m1.id, m2.id, m3.id, m4.id].sort())

  // Delete handles active and archived tiers in one batch.
  const deleted = await batch('delete', [m3.id, m1.id, 'ghost-id'])
  assert.equal(deleted.statusCode, 200, JSON.stringify(deleted.body))
  assert.deepEqual([...deleted.body.succeeded].sort(), [m1.id, m3.id].sort())
  assert.equal(deleted.body.failed.length, 1)
  assert.equal(deleted.body.failed[0].code, 'NOT_FOUND')
  assert.equal(store.readMemoryAny(workspace.id, m3.id), null)
  assert.equal(store.readMemoryAny(workspace.id, m1.id), null)
  assert.equal(deleted.body.updated.length, 0)

  // The other workspace is untouched.
  assert.equal(store.readMemory(other.id, otherMemory.id).title, 'Other keep')

  // Invalid requests are rejected before touching any memory.
  const badAction = await batch('explode', [m2.id])
  assert.equal(badAction.statusCode, 400)
  assert.equal(badAction.body.error.code, 'INVALID_ARGUMENT')
  const emptyIds = await batch('archive', [])
  assert.equal(emptyIds.statusCode, 400)
  const badIds = await batch('archive', ['   '])
  assert.equal(badIds.statusCode, 400)
  const wrongMethod = await callApi(handler, 'GET', '/memories/batch')
  assert.equal(wrongMethod.statusCode, 405)
})

test('memory routes are registered as an authenticated prefix route', (t) => {
  const { store, rootDir } = makeStore(t)
  const workspace = makeWorkspace('ws-register')
  seedWorkspace(store, workspace)
  const registered = []
  const webServer = { register(route) { registered.push(route); return () => {} } }
  const dispose = registerMemoryRoutes(webServer, {
    store,
    workspaceRegistry: { list: () => [workspace] },
    getConfig: () => ({}),
  })
  assert.equal(typeof dispose, 'function')
  assert.equal(registered.length, 1)
  assert.equal(registered[0].kind, 'prefix')
  assert.equal(registered[0].path, API_PREFIX)
  assert.equal(typeof registered[0].handler, 'function')
  // Do not pass auth: the DSH web server defaults to "required".
  assert.equal('auth' in registered[0], false)
  assert.equal(rootDir.startsWith(os.tmpdir()), true)
  assert.equal(registerMemoryRoutes(null, {}), undefined)
})

test('workspace records and dashboard report the default environment directory', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-env', title: 'dsh-play', defaultEnvironmentId: 'env-1', sessionIds: [] }
  seedWorkspace(store, workspace)
  const registry = {
    list: () => [workspace],
    environments: { mainDirectory: id => (id === 'env-1' ? 'D:\\E\\dsh-play' : '') },
  }
  const handler = createMemoryApiHandler({ store, workspaceRegistry: registry, getConfig: () => ({}) })
  const workspaces = await callApi(handler, 'GET', '/workspaces')
  assert.equal(workspaces.statusCode, 200, JSON.stringify(workspaces.body))
  assert.equal(workspaces.body.workspaces.length, 1)
  assert.equal(workspaces.body.workspaces[0].path, 'D:\\E\\dsh-play')
  const dash = await callApi(handler, 'GET', '/dashboard?workspaceId=ws-env')
  assert.equal(dash.statusCode, 200, JSON.stringify(dash.body))
  assert.equal(dash.body.workspaces.length, 1)
  assert.equal(dash.body.workspaces[0].path, 'D:\\E\\dsh-play')
})
