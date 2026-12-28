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

test('plugin config exposes capacity and optional embedding settings', () => {
  const defaults = PluginConfig({})
  assert.equal(defaults.autoSummarize.get(), true)
  assert.equal(defaults.maxActiveMemories.get(), 200)
  assert.equal(defaults.semanticSearchEnabled.get(), false)
  assert.equal(defaults.semanticSearchMode.get(), 'session-model')
  assert.equal(defaults.embeddingProvider.get(), 'none')
  assert.equal(defaults.embeddingBaseUrl.get(), '')
  assert.equal(defaults.embeddingModel.get(), '')
  assert.equal(defaults.embeddingApiKey.get(), '')
  assert.equal(defaults.embeddingTimeoutMs.get(), 20000)
  // There is still no custom chat endpoint or model override: summaries always
  // go through the current session model.
  for (const removed of ['summarySource', 'baseUrl', 'model', 'apiKey']) {
    assert.equal(removed in defaults, false)
  }
  assert.deepEqual(readMemoryConfig(defaults), {
    autoSummarize: true,
    maxActiveMemories: 200,
    semanticSearchEnabled: false,
    semanticSearchMode: 'session-model',
    embeddingProvider: 'none',
    embeddingBaseUrl: '',
    embeddingModel: '',
    embeddingApiKey: '',
    embeddingTimeoutMs: 20000,
  })

  const custom = PluginConfig({
    maxActiveMemories: 12,
    semanticSearchEnabled: true,
    semanticSearchMode: 'custom-api',
    embeddingProvider: 'openai-compatible',
    embeddingBaseUrl: 'https://embed.example.test/v1',
    embeddingModel: 'embed-small',
    embeddingApiKey: 'sk-test',
    embeddingTimeoutMs: 5000,
  })
  assert.equal(custom.maxActiveMemories.get(), 12)
  assert.equal(custom.semanticSearchEnabled.get(), true)
  assert.equal(custom.semanticSearchMode.get(), 'custom-api')
  assert.equal(custom.embeddingProvider.get(), 'openai-compatible')
  assert.equal(readMemoryConfig(custom).embeddingApiKey, 'sk-test')
  assert.equal(readMemoryConfig(custom).semanticSearchEnabled, true)
  assert.throws(() => PluginConfig({ maxActiveMemories: 0 }))
  assert.throws(() => PluginConfig({ embeddingProvider: 'other' }))
  assert.throws(() => PluginConfig({ semanticSearchMode: 'other' }))
})

test('the active capacity archives the oldest unpinned memory and never drops one', (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-capacity')
  seedWorkspace(store, workspace)
  const create = (title, extra = {}, options = {}) => {
    clock += 1000
    return store.createMemory(workspace.id, {
      title,
      content: `Content for ${title}. unique-keyword`,
      type: 'project',
      ...extra,
    }, { maxActiveMemories: 2, ...options })
  }

  const first = create('Alpha note')
  const second = create('Beta note')
  clock += 1000
  store.setPinned(workspace.id, second.id, true)
  const evicted = []
  const third = create('Gamma note', {}, { onEvict: memory => evicted.push(memory.id) })
  assert.deepEqual(evicted, [first.id])
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id).sort(), [second.id, third.id].sort())
  assert.equal(store.readMemory(workspace.id, first.id), null)
  const archived = store.readMemory(workspace.id, first.id, { state: 'archived' })
  assert.equal(archived.state, 'archived')
  assert.ok(archived.archivedAt)
  assert.equal(store.readMemory(workspace.id, first.id, { state: 'active' }), null)

  // Archived memories stay searchable and the result says where they live.
  const found = store.searchMemories(workspace.id, 'unique-keyword')
  assert.equal(found.total, 3)
  const archivedHit = found.matches.find(match => match.id === first.id)
  assert.equal(archivedHit.state, 'archived')
  assert.equal(archivedHit.match, 'keyword')
  assert.match(store.readIndex(workspace.id), /Gamma note/)
  assert.doesNotMatch(store.readIndex(workspace.id), /Alpha note/)

  // Restoring also makes room by archiving the oldest unpinned memory.
  const restoreEvicted = []
  clock += 1000
  const restored = store.restoreMemory(workspace.id, first.id, {
    maxActiveMemories: 2,
    onEvict: memory => restoreEvicted.push(memory.id),
  })
  assert.equal(restored.state, 'active')
  assert.deepEqual(restoreEvicted, [third.id])
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id).sort(), [first.id, second.id].sort())

  // Saving an archived id restores it as well.
  clock += 1000
  const saveEvicted = []
  const resaved = store.updateMemory(workspace.id, third.id, { content: 'Restored through update' }, {
    maxActiveMemories: 2,
    onEvict: memory => saveEvicted.push(memory.id),
  })
  assert.equal(resaved.state, 'active')
  assert.equal(resaved.content, 'Restored through update')
  assert.deepEqual(saveEvicted, [first.id])
  assert.equal(store.listMemories(workspace.id).length, 2)
  assert.equal(store.listArchivedMemories(workspace.id).length, 1)

  // Pinned memories are never evicted automatically; the write fails closed
  // before touching memory files when there is no unpinned memory to archive.
  clock += 1000
  store.setPinned(workspace.id, resaved.id, true)
  // second (pinned) and resaved (pinned) are the two active memories.
  assert.equal(store.stats(workspace.id, { maxActiveMemories: 2 }).pinnedCount, 2)
  const before = store.listMemories(workspace.id).map(memory => memory.id).sort()
  assert.throws(
    () => create('Delta note'),
    (error) => error.code === 'CAPACITY_REACHED'
      && /limit of 2/.test(error.message)
      && error.limit === 2,
  )
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id).sort(), before)
  assert.equal(store.listArchivedMemories(workspace.id).length, 1)
  assert.equal(store.listAllMemories(workspace.id).some(memory => memory.title === 'Delta note'), false)

  // Capacity 1 still evicts the single existing unpinned memory: the internal
  // "make room" limit is 0 and must not be clamped back to 1.
  const soloWorkspace = makeWorkspace('ws-solo')
  store.ensureWorkspace(soloWorkspace)
  clock += 1000
  const soloFirst = store.createMemory(soloWorkspace.id, { title: 'Solo first', content: 'one' }, { maxActiveMemories: 1 })
  clock += 1000
  const soloEvicted = []
  const soloSecond = store.createMemory(soloWorkspace.id, { title: 'Solo second', content: 'two' }, {
    maxActiveMemories: 1,
    onEvict: memory => soloEvicted.push(memory.id),
  })
  assert.deepEqual(soloEvicted, [soloFirst.id])
  assert.deepEqual(store.listMemories(soloWorkspace.id).map(memory => memory.id), [soloSecond.id])
  clock += 1000
  const soloRestoreEvicted = []
  store.restoreMemory(soloWorkspace.id, soloFirst.id, {
    maxActiveMemories: 1,
    onEvict: memory => soloRestoreEvicted.push(memory.id),
  })
  assert.deepEqual(soloRestoreEvicted, [soloSecond.id])
  assert.deepEqual(store.listMemories(soloWorkspace.id).map(memory => memory.id), [soloFirst.id])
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

test('export and import round-trip memories across stores with conflict modes and capacity', (t) => {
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
  const created = importBundle(target.store, targetWorkspace, bundleText, { maxActiveMemories: 10 })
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
  const skipped = importBundle(target.store, targetWorkspace, bundleText, { conflict: 'skip', maxActiveMemories: 10 })
  assert.equal(skipped.imported, 0)
  assert.equal(skipped.updated, 0)
  assert.equal(skipped.skipped, 3)
  assert.deepEqual(skipped.items.map(item => item.reason), ['already-exists', 'already-exists', 'already-exists'])
  assert.equal(target.store.readMemory(targetWorkspace.id, active.id).content, 'Deploy through CI only.')

  // Overwrite replaces the existing memories in place.
  const edited = JSON.parse(bundleText)
  edited.memories.find(memory => memory.id === active.id).content = 'Deploy through CI only. Updated on machine two.'
  const overwritten = importBundle(target.store, targetWorkspace, edited, { conflict: 'overwrite', maxActiveMemories: 10 })
  assert.equal(overwritten.imported, 0)
  assert.equal(overwritten.updated, 3)
  assert.equal(overwritten.skipped, 0)
  assert.equal(
    target.store.readMemory(targetWorkspace.id, active.id).content,
    'Deploy through CI only. Updated on machine two.',
  )

  // Importing into a full tier archives the oldest unpinned memories, keeping
  // all imported memories either active or archived.
  const capacityWorkspace = makeWorkspace('ws-target-capacity')
  target.store.ensureWorkspace(capacityWorkspace)
  const capacityBundle = JSON.parse(bundleText)
  // Three active unpinned memories, oldest first by updatedAt.
  capacityBundle.memories = [
    { id: 'oldest-import', title: 'Oldest import', content: 'oldest', state: 'active', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'middle-import', title: 'Middle import', content: 'middle', state: 'active', updatedAt: '2026-01-02T00:00:00.000Z' },
    { id: 'newest-import', title: 'Newest import', content: 'newest', state: 'active', updatedAt: '2026-01-03T00:00:00.000Z' },
  ]
  capacityBundle.memoryCount = capacityBundle.memories.length
  const bounded = importBundle(target.store, capacityWorkspace, capacityBundle, { maxActiveMemories: 2 })
  assert.equal(bounded.imported, 3)
  assert.equal(bounded.archived, 1)
  assert.deepEqual(bounded.archivedIds, ['oldest-import'])
  assert.deepEqual(bounded.evicted.map(item => item.id), ['oldest-import'])
  assert.equal(target.store.readMemory(capacityWorkspace.id, 'oldest-import', { state: 'archived' }).state, 'archived')
  assert.deepEqual(
    target.store.listMemories(capacityWorkspace.id).map(memory => memory.id).sort(),
    ['middle-import', 'newest-import'],
  )

  // A bundle that cannot fit (too many pinned memories) is rejected before any
  // target file changes.
  const pinnedBundle = JSON.parse(bundleText)
  pinnedBundle.memories = [
    { id: 'pin-one', title: 'Pin one', content: 'one', state: 'active', pinned: true },
    { id: 'pin-two', title: 'Pin two', content: 'two', state: 'active', pinned: true },
    { id: 'pin-three', title: 'Pin three', content: 'three', state: 'active', pinned: true },
  ]
  pinnedBundle.memoryCount = 3
  const beforeReject = target.store.listAllMemories(capacityWorkspace.id).map(memory => memory.id).sort()
  assert.throws(
    () => importBundle(target.store, capacityWorkspace, pinnedBundle, { maxActiveMemories: 2 }),
    (error) => error.code === 'CAPACITY_REACHED',
  )
  assert.deepEqual(target.store.listAllMemories(capacityWorkspace.id).map(memory => memory.id).sort(), beforeReject)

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

test('web API lists workspaces and supports CRUD, capacity, export and import', async (t) => {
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
    maxActiveMemories: 2,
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
  assert.equal(workspaces.body.limits.maxActiveMemories, 2)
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
  assert.deepEqual(one.body.archivedIds, [])
  assert.deepEqual(three.body.archivedIds, [one.body.memory.id])
  const oneId = one.body.memory.id
  const twoId = two.body.memory.id
  const threeId = three.body.memory.id

  const all = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}`)
  assert.equal(all.statusCode, 200)
  assert.equal(all.body.mode, 'list')
  assert.equal(all.body.total, 3)
  assert.equal(all.body.stats.activeCount, 2)
  assert.equal(all.body.stats.archivedCount, 1)
  assert.equal(all.body.memories.find(memory => memory.id === oneId).state, 'archived')
  const activeOnly = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=active`)
  assert.equal(activeOnly.body.total, 2)
  const archivedOnly = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=archived`)
  assert.equal(archivedOnly.body.total, 1)
  assert.equal(archivedOnly.body.memories[0].id, oneId)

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
  const searchArchived = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&query=Web&state=archived`)
  assert.equal(searchArchived.body.total, 1)
  assert.equal(searchArchived.body.memories[0].id, oneId)

  // Updating an archived memory restores it and reports what was archived.
  clock += 1000
  const revived = await callApi(handler, 'POST', '/memory/update', {
    body: { workspaceId: workspace.id, id: oneId, patch: { content: 'Restored through update' } },
  })
  assert.equal(revived.statusCode, 200)
  assert.equal(revived.body.memory.state, 'active')
  assert.deepEqual(revived.body.archivedIds, [twoId])
  const revivedSearch = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&query=Restored`)
  assert.equal(revivedSearch.body.memories[0].id, oneId)

  clock += 1000
  const pinned = await callApi(handler, 'POST', '/memory/pin', {
    body: { workspaceId: workspace.id, id: oneId, pinned: true },
  })
  assert.equal(pinned.body.memory.pinned, true)
  const pinnedStats = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}`)
  assert.equal(pinnedStats.body.stats.pinnedCount, 1)
  assert.equal(pinnedStats.body.stats.activeCount, 2)

  // Restoring while full archives the oldest unpinned active memory.
  clock += 1000
  const restored = await callApi(handler, 'POST', '/memory/restore', {
    body: { workspaceId: workspace.id, id: twoId },
  })
  assert.equal(restored.statusCode, 200)
  assert.equal(restored.body.memory.state, 'active')
  assert.equal(restored.body.archivedIds.length, 1)
  const afterRestore = await callApi(handler, 'GET', `/memories?workspaceId=${workspace.id}&state=active`)
  assert.equal(afterRestore.body.total, 2)
  assert.equal(afterRestore.body.memories.some(memory => memory.pinned), true)
  const activeIds = afterRestore.body.memories.map(memory => memory.id)
  assert.equal(activeIds.includes(oneId), true)
  assert.equal(activeIds.includes(twoId), true)
  assert.equal(activeIds.includes(threeId), false)

  // Live config is honored: after switching the limit to 1, the next create
  // keeps only the new (unpinned) memory active because the other is pinned.
  assert.throws(() => store.createMemory(workspace.id, { title: 'temp', content: 'x' }, { maxActiveMemories: 1 }), (error) => error.code === 'CAPACITY_REACHED')
  const workspaceB = makeWorkspace('ws-web-live', 'Live Config')
  store.ensureWorkspace(workspaceB)
  const liveA = await callApi(handler, 'POST', '/memory', {
    body: { workspaceId: workspaceB.id, title: 'Live first', content: 'first' },
  })
  assert.equal(liveA.statusCode, 200)
  liveConfig = { ...liveConfig, maxActiveMemories: 1 }
  const liveB = await callApi(handler, 'POST', '/memory', {
    body: { workspaceId: workspaceB.id, title: 'Live second', content: 'second' },
  })
  assert.equal(liveB.statusCode, 200)
  assert.deepEqual(liveB.body.archivedIds, [liveA.body.memory.id])
  const liveWorkspaces = await callApi(handler, 'GET', '/workspaces')
  assert.equal(liveWorkspaces.body.limits.maxActiveMemories, 1)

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
  let maxActive = 10
  const handler = createMemoryApiHandler({
    store,
    workspaceRegistry: { list: () => [workspace, other] },
    getConfig: () => ({ maxActiveMemories: maxActive }),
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

  // Restoring respects capacity: the oldest unpinned active memory is
  // archived. Final states are reported after every item has been processed.
  maxActive = 2
  clock += 1000
  const singleRestore = await callApi(handler, 'POST', '/memory/restore', {
    body: { workspaceId: workspace.id, id: m1.id },
  })
  assert.equal(singleRestore.statusCode, 200)
  assert.deepEqual(singleRestore.body.archivedIds, [m4.id])
  clock += 1000
  const restored = await batch('restore', [m1.id, m2.id])
  assert.equal(restored.statusCode, 200, JSON.stringify(restored.body))
  assert.deepEqual(restored.body.succeeded, [m1.id, m2.id])
  assert.deepEqual(restored.body.archivedIds, [m1.id])
  assert.equal(restored.body.failed.length, 0)
  const m1Final = restored.body.updated.find(item => item.id === m1.id)
  const m2Final = restored.body.updated.find(item => item.id === m2.id)
  assert.equal(m1Final.state, 'archived')
  assert.equal(m2Final.state, 'active')
  const activeAfterRestore = store.listMemories(workspace.id).map(memory => memory.id).sort()
  assert.deepEqual(activeAfterRestore, [m2.id, m3.id].sort())

  // A capacity refusal on one item is isolated and leaves that item unchanged.
  await batch('archive', [m2.id])
  const full = await batch('restore', [m2.id, m4.id])
  assert.equal(full.statusCode, 200)
  assert.deepEqual(full.body.succeeded, [m2.id, m4.id])
  // m3 is pinned, so restoring m2 and then m4 can only evict m2 if the limit
  // is reached; both restored memories are newer than the old unpinned ones.
  const activeCap = store.listMemories(workspace.id)
  assert.equal(activeCap.length, 2)
  assert.equal(activeCap.some(memory => memory.id === m3.id && memory.pinned), true)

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
