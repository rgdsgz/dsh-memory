import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

import { MemoryStore } from '../lib/store.js'
import { summarizeSession } from '../lib/summarizer.js'
import {
  API_PREFIX,
  createMemoryApiHandler,
} from '../lib/web.js'
import {
  SUPPLEMENT_SYSTEM_PROMPT,
  chunkTranscript,
  createSupplementManager,
  isUsableSessionHeader,
} from '../lib/supplement.js'
import { loadClient } from './helpers/client-harness.mjs'

const BASE = 1_800_000_000_000

function removeTree(target) {
  let stat
  try {
    stat = fs.lstatSync(target)
  } catch {
    return
  }
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target)) removeTree(path.join(target, name))
    fs.rmdirSync(target)
  } else {
    fs.unlinkSync(target)
  }
}

function setup(t) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-supplement-'))
  t.after(() => removeTree(rootDir))
  let clock = BASE
  const store = new MemoryStore({ rootDir, now: () => clock })
  store.ensureState()
  return {
    rootDir,
    store,
    now: () => clock,
    setClock: value => { clock = value },
  }
}

function oldHeader(id, createdAt = BASE - 10_000, extra = {}) {
  return { id, createdAt, ...extra }
}

function makeWorkspace(id, { title = id, path = `D:\\${id}`, headers = [], archivedSessions = [] } = {}) {
  const sessionIds = headers.map(header => header.id)
  const workspace = {
    id,
    title,
    path,
    sessionIds,
    archivedSessionIds: archivedSessions,
    attached: [],
    getSessionHeaders() {
      return headers.slice()
    },
    async attachSession(sessionId) {
      workspace.attached.push(sessionId)
      if (!sessionIds.includes(sessionId)) sessionIds.push(sessionId)
    },
  }
  return workspace
}

function userEvent(seq, text) {
  return {
    seq,
    type: 'user/message',
    data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] },
  }
}

function assistantEvent(seq, text) {
  return {
    seq,
    type: 'assistant/message',
    data: { message: { role: 'assistant', content: [{ type: 'text', text }] } },
  }
}

function makeLlm() {
  return {
    listProviders: () => [
      { id: 'p', name: 'Provider P' },
      { id: 'image', name: 'Image Only' },
    ],
    listModels: async providerId => (
      providerId === 'p'
        ? [
          { id: 'm1', name: 'Model One', description: 'text model' },
          { id: 'vision', name: 'Vision', inputModalities: ['image'] },
        ]
        : [{ id: 'img', name: 'Image', inputModalities: ['image'] }]
    ),
  }
}

async function waitForJob(manager, workspaceId, predicate = job => job && job.status !== 'running') {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const job = manager.getStatus({ workspaceId })
    if (predicate(job)) return job
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error('supplement job did not finish')
}

function makeRequest(method, url, body) {
  const payload = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(payload)
  req.method = method
  req.url = url
  req.headers = { 'content-type': 'application/json' }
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

async function callApi(handler, method, route, body) {
  const req = makeRequest(method, `${API_PREFIX}${route}`, body)
  const { res, done } = makeResponse()
  await handler(req, res)
  return await done
}

test('session eligibility skips archived, subagent, side, supplement and post-install sessions', (t) => {
  const { store } = setup(t)
  store.markSupplementSession('s-sup', 'ws')
  const archived = new Set(['s-archived'])
  const check = (header, extra = {}) => isUsableSessionHeader(header, { store, archived, ...extra })

  assert.equal(check(oldHeader('s-old')), true)
  assert.equal(check(oldHeader('s-archived')), false)
  assert.equal(check(oldHeader('s-sub', BASE - 5000, { origin: 'subagent' })), false)
  assert.equal(check(oldHeader('s-side', BASE - 5000, { origin: 'side' })), false)
  assert.equal(check(oldHeader('s-sup')), false)
  assert.equal(check(oldHeader('s-new', BASE + 10)), false)
  assert.equal(check(oldHeader('s-at-boundary', BASE)), false)
  assert.equal(check({ id: 's-no-time' }), false)
  assert.equal(check(oldHeader('s-rewind', BASE - 5000, { origin: 'rewind' })), true)
  assert.equal(check(oldHeader('s-old'), { installedAt: BASE - 4000 }), true)
  assert.equal(check(oldHeader('s-old'), { installedAt: BASE - 20_000 }), false)
})

test('chunkTranscript splits on paragraph boundaries and hard-splits long blocks', () => {
  assert.deepEqual(chunkTranscript('a\n\nb\n\nc', 4), ['a\n\nb', 'c'])
  assert.deepEqual(chunkTranscript('a\n\nb\n\nc', 3), ['a', 'b', 'c'])
  assert.deepEqual(chunkTranscript('abcdef', 4), ['abcd', 'ef'])
  assert.deepEqual(chunkTranscript('', 10), [])
})

test('listWorkspaces returns zero-memory active workspaces with only usable old sessions', (t) => {
  const { store } = setup(t)
  const headers = [
    oldHeader('old-1', BASE - 30_000),
    oldHeader('old-2', BASE - 20_000),
    oldHeader('sub', BASE - 15_000, { origin: 'subagent' }),
    oldHeader('side', BASE - 14_000, { origin: 'side' }),
    oldHeader('archived-session', BASE - 12_000),
    oldHeader('new-session', BASE + 1000),
  ]
  store.markSupplementSession('supplement-session', 'empty')
  headers.push(oldHeader('supplement-session', BASE - 9000))
  const empty = makeWorkspace('empty', {
    title: 'Empty Workspace',
    headers,
    archivedSessions: ['archived-session'],
  })
  const withMemory = makeWorkspace('with-memory', {
    title: 'Has Memory',
    headers: [oldHeader('mem-session', BASE - 8000)],
  })
  store.createMemory('with-memory', { title: 'Existing', content: 'already remembered', type: 'project' })
  const archivedWorkspace = makeWorkspace('archived-ws', {
    title: 'Archived WS',
    headers: [oldHeader('arch-session', BASE - 7000)],
  })
  store.archiveWorkspace('archived-ws')
  const deletedWorkspace = makeWorkspace('deleted-ws', {
    title: 'Deleted WS',
    headers: [oldHeader('del-session', BASE - 6000)],
  })
  store.deleteWorkspace('deleted-ws')
  const noUsable = makeWorkspace('no-usable', {
    title: 'No Usable Sessions',
    headers: [oldHeader('fresh', BASE + 5000)],
  })
  const registry = { list: () => [empty, withMemory, archivedWorkspace, deletedWorkspace, noUsable] }
  const manager = createSupplementManager({ store, workspaceRegistry: registry, llm: makeLlm(), now: () => BASE })

  const workspaces = manager.listWorkspaces()
  assert.deepEqual(workspaces.map(item => item.id), ['empty', 'no-usable'])
  assert.deepEqual(workspaces.find(item => item.id === 'empty'), {
    id: 'empty',
    title: 'Empty Workspace',
    path: 'D:\\empty',
    usableSessionCount: 2,
  })
  assert.equal(workspaces.find(item => item.id === 'no-usable').usableSessionCount, 0)
})

test('listModels exposes only providers with text-capable models', async (t) => {
  const { store } = setup(t)
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [] },
    llm: makeLlm(),
    now: () => BASE,
  })
  assert.deepEqual(await manager.listModels(), [
    {
      id: 'p',
      name: 'Provider P',
      models: [{ provider: 'p', id: 'm1', name: 'Model One', description: 'text model' }],
    },
  ])
})

test('direct supplement summarizes old sessions, writes at one anchor, and advances cursors', async (t) => {
  const { store } = setup(t)
  const headers = [
    oldHeader('s1', BASE - 30_000),
    oldHeader('s2', BASE - 20_000),
    oldHeader('archived-one', BASE - 25_000),
  ]
  const workspace = makeWorkspace('ws-direct', { title: 'Direct Workspace', headers, archivedSessions: ['archived-one'] })
  const sessionEvents = {
    s1: [userEvent(1, 'We use SQLite for local storage.'), assistantEvent(2, 'Understood.')],
    s2: [userEvent(1, 'Always use tabs for indentation.')],
    'archived-one': [userEvent(1, 'Archived content must not be read.')],
  }
  const read = []
  const calls = []
  const llm = makeLlm()
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [workspace] },
    llm,
    sessionQuery: {
      async readSession(id) {
        read.push(id)
        return { events: sessionEvents[id] ?? [] }
      },
    },
    now: () => BASE,
    requestSummary: async input => {
      calls.push(input)
      if (input.transcript.includes('SQLite')) {
        return JSON.stringify([{
          title: 'Uses SQLite',
          description: 'Storage choice for the project.',
          type: 'project',
          content: 'The project stores data in SQLite.',
          tags: ['sqlite'],
        }])
      }
      return JSON.stringify([{
        title: 'Uses tabs',
        description: 'Indentation convention.',
        type: 'feedback',
        content: 'Always use tabs for indentation.',
        tags: ['style'],
      }])
    },
  })

  const started = await manager.start({ workspaceId: 'ws-direct', provider: 'p', model: 'm1', mode: 'direct' })
  assert.equal(started.status, 'running')
  assert.equal(started.mode, 'direct')
  const job = await waitForJob(manager, 'ws-direct')
  assert.equal(job.status, 'completed')
  assert.equal(job.totalSessions, 2)
  assert.equal(job.processedSessions, 2)
  assert.equal(job.created, 2)
  assert.equal(job.failedSessions, 0)
  assert.deepEqual(job.errors, [])
  assert.deepEqual(read, ['s1', 's2'])
  assert.equal(calls.length, 2)
  assert.equal(calls[0].selection.provider, 'p')
  assert.equal(calls[0].selection.model, 'm1')
  assert.equal(calls[0].systemPrompt, SUPPLEMENT_SYSTEM_PROMPT)
  assert.equal(calls[0].transcriptHeading, 'HISTORICAL SESSION TRANSCRIPT')
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.equal(calls[0].memories.length, 0)
  assert.equal(calls[1].memories.length, 1)

  const memories = store.listMemories('ws-direct')
  assert.equal(memories.length, 2)
  assert.deepEqual(memories.map(memory => memory.originSessionId).sort(), ['s1', 's2'])
  const forgetting = store.forgettingStatus('ws-direct')
  for (const entry of forgetting) {
    assert.equal(entry.anchoredAt, job.startedAt)
    assert.equal(entry.position, 0)
    assert.equal(entry.weight, 1)
  }
  assert.equal(store.getSessionCursor('s1'), 2)
  assert.equal(store.getSessionCursor('s2'), 1)
  assert.equal(store.getSessionCursor('archived-one'), 0)
  assert.equal(JSON.stringify(job).includes('anchorMs'), false)
})

test('long transcripts are chunked and sent in bounded pieces', async (t) => {
  const { store } = setup(t)
  const workspace = makeWorkspace('ws-long', { headers: [oldHeader('long-1')] })
  const calls = []
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [workspace] },
    llm: makeLlm(),
    sessionQuery: {
      async readSession() {
        return { events: [userEvent(1, 'A'.repeat(40_000))] }
      },
    },
    now: () => BASE,
    requestSummary: async input => {
      calls.push(input.transcript)
      return '[]'
    },
  })
  await manager.start({ workspaceId: 'ws-long', provider: 'p', model: 'm1' })
  const job = await waitForJob(manager, 'ws-long')
  assert.equal(job.status, 'completed')
  assert.equal(job.created, 0)
  assert.ok(calls.length >= 3)
  for (const transcript of calls) assert.ok(transcript.length <= 18_000)
})

test('a failed session yields partial status, records the error, and leaves its cursor untouched', async (t) => {
  const { store } = setup(t)
  const workspace = makeWorkspace('ws-partial', {
    headers: [oldHeader('ok', BASE - 20_000), oldHeader('bad', BASE - 10_000)],
  })
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [workspace] },
    llm: makeLlm(),
    sessionQuery: {
      async readSession(id) {
        if (id === 'bad') throw new Error('corrupt session log')
        return { events: [userEvent(3, 'The project keeps a CHANGELOG.')] }
      },
    },
    now: () => BASE,
    requestSummary: async () => JSON.stringify([{
      title: 'Keeps a changelog',
      description: 'Release notes convention.',
      type: 'project',
      content: 'The project keeps a CHANGELOG.',
    }]),
  })
  await manager.start({ workspaceId: 'ws-partial', provider: 'p', model: 'm1' })
  const job = await waitForJob(manager, 'ws-partial')
  assert.equal(job.status, 'partial')
  assert.equal(job.processedSessions, 1)
  assert.equal(job.failedSessions, 1)
  assert.equal(job.created, 1)
  assert.match(job.errors[0], /^bad: corrupt session log/)
  assert.equal(store.getSessionCursor('ok'), 3)
  assert.equal(store.getSessionCursor('bad'), 0)
  assert.equal(store.stats('ws-partial').activeCount, 1)
})

test('starting is validated, serialized per workspace, and can be cancelled in flight', async (t) => {
  const { store } = setup(t)
  const workspace = makeWorkspace('ws-cancel', { headers: [oldHeader('c1')] })
  const noSessions = makeWorkspace('ws-fresh', { headers: [oldHeader('fresh', BASE + 1000)] })
  let notifyStarted
  const started = new Promise(resolve => { notifyStarted = resolve })
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [workspace, noSessions] },
    llm: makeLlm(),
    sessionQuery: { async readSession() { return { events: [userEvent(1, 'cancel me')] } } },
    now: () => BASE,
    requestSummary: ({ signal }) => {
      notifyStarted()
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('aborted')
          error.name = 'AbortError'
          reject(error)
        }, { once: true })
      })
    },
  })

  await assert.rejects(
    manager.start({ workspaceId: 'ws-cancel', provider: 'p', model: 'm1', mode: 'nope' }),
    error => error.code === 'SUPPLEMENT_BAD_INPUT' && error.status === 400,
  )
  await assert.rejects(
    manager.start({ workspaceId: 'ws-cancel', provider: 'p', model: 'missing', mode: 'direct' }),
    error => error.code === 'SUPPLEMENT_MODEL_UNAVAILABLE' && error.status === 409,
  )
  await assert.rejects(
    manager.start({ workspaceId: 'ws-fresh', provider: 'p', model: 'm1', mode: 'direct' }),
    error => error.code === 'SUPPLEMENT_NO_SESSIONS' && error.status === 409,
  )
  await assert.rejects(
    manager.start({ workspaceId: 'ws-missing', provider: 'p', model: 'm1', mode: 'direct' }),
    error => error.code === 'SUPPLEMENT_WORKSPACE_NOT_ELIGIBLE' && error.status === 409,
  )

  const job = await manager.start({ workspaceId: 'ws-cancel', provider: 'p', model: 'm1' })
  await started
  await assert.rejects(
    manager.start({ workspaceId: 'ws-cancel', provider: 'p', model: 'm1' }),
    error => error.code === 'SUPPLEMENT_IN_PROGRESS' && error.status === 409,
  )
  const cancelled = manager.cancel({ jobId: job.id })
  assert.equal(cancelled.cancelRequested, true)
  const finished = await waitForJob(manager, 'ws-cancel')
  assert.equal(finished.status, 'cancelled')
  assert.equal(finished.processedSessions, 0)
  assert.equal(finished.failedSessions, 0)
  assert.ok(finished.finishedAt)
  assert.equal(manager.getStatus({ jobId: 'missing' }), null)
})

test('agent mode attaches and marks its session, reanchors saved memories, and disposes the handle', async (t) => {
  const { store, setClock } = setup(t)
  const workspace = makeWorkspace('ws-agent', {
    title: 'Agent Workspace',
    path: 'D:\\agent-workspace',
    headers: [oldHeader('old-agent-session')],
  })
  let disposed = 0
  let createOptions
  let followup
  const manager = createSupplementManager({
    store,
    workspaceRegistry: { list: () => [workspace] },
    llm: makeLlm(),
    agents: {
      async create(options) {
        createOptions = options
        const agent = {
          session: { id: 'agent-session-1' },
          async followup(message) {
            followup = message
          },
          async whenIdle() {
            setClock(BASE + 60_000)
            store.createMemory('ws-agent', {
              title: 'Agent saved memory',
              description: 'Saved by the supplement agent.',
              type: 'project',
              content: 'The agent inspected the workspace and saved this.',
            }, { sessionId: 'agent-session-1' })
          },
          cancel() {},
        }
        return {
          agent,
          async dispose() { disposed += 1 },
        }
      },
    },
    now: () => BASE,
  })

  await manager.start({ workspaceId: 'ws-agent', provider: 'p', model: 'm1', mode: 'agent' })
  const job = await waitForJob(manager, 'ws-agent')
  assert.equal(job.status, 'completed')
  assert.equal(job.mode, 'agent')
  assert.equal(job.processedSessions, 1)
  assert.equal(job.created, 1)
  assert.equal(job.agentSessionId, 'agent-session-1')
  assert.deepEqual(workspace.attached, ['agent-session-1'])
  assert.equal(store.isSupplementSession('agent-session-1'), true)
  assert.equal(createOptions.meta.cwd, 'D:\\agent-workspace')
  assert.deepEqual(createOptions.agentOptions, { provider: 'p', model: 'm1' })
  assert.equal(followup.source.kind, 'user')
  assert.match(followup.content[0].text, /Agent Workspace/)
  assert.match(followup.content[0].text, /memory_save/)
  assert.equal(disposed, 1)

  setClock(BASE)
  const memories = store.listMemories('ws-agent')
  assert.equal(memories.length, 1)
  assert.equal(memories[0].originSessionId, 'agent-session-1')
  const [entry] = store.forgettingStatus('ws-agent')
  assert.equal(entry.anchoredAt, job.startedAt)
  assert.equal(entry.position, 0)
  assert.equal(entry.weight, 1)
})

test('supplement session marker persists and automatic summaries skip it', async (t) => {
  const { rootDir, store } = setup(t)
  store.markSupplementSession('sup-session', 'ws-x')
  const reloaded = new MemoryStore({ rootDir, now: () => BASE })
  assert.equal(reloaded.isSupplementSession('sup-session'), true)
  assert.equal(reloaded.isSupplementSession('other'), false)

  const result = await summarizeSession({
    store: reloaded,
    workspace: { id: 'ws-x' },
    session: {
      id: 'sup-session',
      seq: 10,
      async readEvents() { throw new Error('supplement sessions must not be auto-summarized') },
    },
    cursor: 3,
    llm: null,
    modelSelection: { provider: 'p', model: 'm1' },
  })
  assert.deepEqual(result, { status: 'supplement-session', cursor: 3 })
  assert.equal(reloaded.getSessionCursor('sup-session'), 0)
})

test('web API exposes supplement routes and reports unavailable cleanly', async (t) => {
  const { store } = setup(t)
  const workspace = makeWorkspace('ws-api', { title: 'API Workspace', headers: [oldHeader('api-1')] })
  const registry = { list: () => [workspace] }
  const manager = createSupplementManager({
    store,
    workspaceRegistry: registry,
    llm: makeLlm(),
    sessionQuery: { async readSession() { return { events: [userEvent(1, 'API transcript')] } } },
    now: () => BASE,
    requestSummary: async () => JSON.stringify([{
      title: 'API memory',
      description: 'Saved through the API job.',
      type: 'project',
      content: 'The API job ran.',
    }]),
  })
  const handler = createMemoryApiHandler({ store, workspaceRegistry: registry, now: () => BASE, supplement: manager })

  const workspaces = await callApi(handler, 'GET', '/supplement/workspaces')
  assert.equal(workspaces.statusCode, 200)
  assert.deepEqual(workspaces.body.workspaces.map(item => item.id), ['ws-api'])

  const models = await callApi(handler, 'GET', '/supplement/models')
  assert.equal(models.statusCode, 200)
  assert.equal(models.body.providers[0].models[0].id, 'm1')

  const invalid = await callApi(handler, 'POST', '/supplement/start', {})
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.body.error.code, 'SUPPLEMENT_BAD_INPUT')

  const started = await callApi(handler, 'POST', '/supplement/start', {
    workspaceId: 'ws-api',
    provider: 'p',
    model: 'm1',
    mode: 'direct',
  })
  assert.equal(started.statusCode, 202)
  assert.equal(started.body.ok, true)
  const finished = await waitForJob(manager, 'ws-api')
  assert.equal(finished.status, 'completed')
  assert.equal(finished.created, 1)

  const status = await callApi(handler, 'GET', `/supplement/status?jobId=${encodeURIComponent(started.body.job.id)}`)
  assert.equal(status.statusCode, 200)
  assert.equal(status.body.job.status, 'completed')
  assert.equal(status.body.job.created, 1)

  const cancel = await callApi(handler, 'POST', '/supplement/cancel', { jobId: started.body.job.id })
  assert.equal(cancel.statusCode, 200)
  assert.equal(cancel.body.job.status, 'completed')

  const without = createMemoryApiHandler({ store, workspaceRegistry: registry, now: () => BASE })
  const unavailable = await callApi(without, 'GET', '/supplement/workspaces')
  assert.equal(unavailable.statusCode, 503)
  assert.equal(unavailable.body.error.code, 'SUPPLEMENT_UNAVAILABLE')
})

test('client exposes the supplement entry, controls, API calls, and complete bilingual copy', () => {
  const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const { dictionaries } = loadClient().__test
  assert.match(source, /t\(view === 'archive' \? 'archiveBack' : 'archiveOpen'\)[\s\S]{0,700}t\(view === 'supplement' \? 'supplementBack' : 'supplementOpen'\)/)
  assert.match(source, /function renderSupplement\(\)/)
  assert.match(source, /requestJson\('\/supplement\/workspaces'\)/)
  assert.match(source, /requestJson\('\/supplement\/models'\)/)
  assert.match(source, /requestJson\('\/supplement\/start'/)
  assert.match(source, /requestJson\('\/supplement\/cancel'/)
  assert.match(source, /requestJson\(`\/supplement\/status\?jobId=\$\{encodeURIComponent\(supplementJob\.id\)\}`\)/)
  assert.match(source, /view === 'supplement'\s*\? renderSupplement\(\)/)
  assert.match(source, /case 'SUPPLEMENT_NO_SESSIONS':[\s\S]{0,80}supplementNoSessions/)
  assert.match(source, /case 'SUPPLEMENT_IN_PROGRESS':[\s\S]{0,80}supplementInProgress/)
  assert.match(source, /case 'SUPPLEMENT_MODEL_UNAVAILABLE':[\s\S]{0,90}supplementModelUnavailable/)
  assert.match(source, /case 'SUPPLEMENT_UNAVAILABLE':[\s\S]{0,80}supplementUnavailable/)
  assert.match(source, /type: 'radio'[\s\S]{0,260}name: 'dshm-supplement-mode'[\s\S]{0,260}setSupplementMode\('direct'\)/)
  assert.match(source, /type: 'radio'[\s\S]{0,260}name: 'dshm-supplement-mode'[\s\S]{0,260}setSupplementMode\('agent'\)/)
  assert.match(source, /running && h\('div', \{ style: \{ \.\.\.s\.hint, marginTop: 8 \} \}, t\('supplementRunningHint'\)\)/)

  const enKeys = Object.keys(dictionaries.en).filter(key => key.startsWith('supplement'))
  const zhKeys = Object.keys(dictionaries.zh).filter(key => key.startsWith('supplement'))
  assert.ok(enKeys.length >= 30)
  assert.deepEqual(enKeys.sort(), zhKeys.sort())
  for (const key of enKeys) {
    assert.equal(typeof dictionaries.en[key], 'string', key)
    assert.ok(dictionaries.en[key].trim().length > 0, key)
    assert.equal(typeof dictionaries.zh[key], 'string', key)
    assert.ok(dictionaries.zh[key].trim().length > 0, key)
  }
  assert.equal(dictionaries.zh.supplementNoSessions, '请先检查工作区或会话状态')
  assert.equal(dictionaries.zh.supplementRunningHint, '正在总结中，速度由工作区体量决定，可以退出此页面，稍后来查看')
})
