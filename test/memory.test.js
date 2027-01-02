import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { findWorkspaceForSession, resolveEligibleWorkspace, sessionCreatedAt, workspaceDirectory } from '../lib/context.js'
import { MEMORY_INDEX, MemoryStore, defaultDataDir, normalizeMemoryId } from '../lib/store.js'
import { renderMemoryContext } from '../lib/prompt.js'
import { createMemoryTools } from '../lib/tools.js'
import { clampTranscript, extractTranscript, hasExplicitRememberRequest, summarySkipReason } from '../lib/transcript.js'
import { Config as PluginConfig } from '../index.js'
import {
  applySummaryItems,
  buildSummaryMessages,
  MIN_TRANSCRIPT_CHARS,
  parseSummaryResponse,
  summarizeSession,
} from '../lib/summarizer.js'

function removeTree(dir) {
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const target = path.join(dir, entry.name)
      if (entry.isDirectory()) removeTree(target)
      else fs.unlinkSync(target)
    }
    fs.rmdirSync(dir)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

function makeStore(t, now = () => 10_000) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-test-'))
  // fs.rmSync(..., {recursive:true}) crashes Node 25 on Windows when a
  // directory still contains a CJK-named file, so clean up component-wise.
  t.after(() => removeTree(rootDir))
  return { rootDir, store: new MemoryStore({ rootDir, now }) }
}

function userEvent(text) {
  return {
    type: 'user/message',
    data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] },
  }
}

function assistantEvent(text) {
  return {
    type: 'assistant/message',
    data: { message: { role: 'assistant', content: [{ type: 'text', text }] } },
  }
}

test('defaultDataDir is derived only from DSH_HOME', () => {
  const home = path.join(os.tmpdir(), 'custom-dsh-home')
  assert.equal(defaultDataDir({ DSH_HOME: home }), path.join(home, 'storages', 'dsh-memory'))
  assert.equal(defaultDataDir({}), path.join(os.homedir(), '.dsh', 'storages', 'dsh-memory'))
})

test('the installation boundary is persisted and survives a new store instance', (t) => {
  let clock = 1_000
  const { rootDir, store } = makeStore(t, () => clock)
  assert.equal(store.ensureState().installedAt, 1_000)
  assert.deepEqual(store.ensureState().sessions, {})

  clock = 5_000
  const restarted = new MemoryStore({ rootDir, now: () => clock })
  assert.equal(restarted.ensureState().installedAt, 1_000)
  assert.equal(JSON.parse(fs.readFileSync(store.statePath, 'utf8')).installedAt, 1_000)
})

test('a damaged state fails closed by moving the old boundary aside', (t) => {
  let clock = 1_000
  const { store, rootDir } = makeStore(t, () => clock)
  fs.mkdirSync(rootDir, { recursive: true })
  fs.writeFileSync(store.statePath, 'not json', 'utf8')
  const state = store.ensureState()
  assert.equal(state.installedAt, 1_000)
  const backups = fs.readdirSync(rootDir).filter(name => name.startsWith('state.json.invalid-'))
  assert.equal(backups.length, 1)
  assert.equal(fs.readFileSync(path.join(rootDir, backups[0]), 'utf8'), 'not json')
})

test('only sessions created after install and attached to a workspace are eligible', (t) => {
  const { store } = makeStore(t, () => 10_000)
  store.ensureState()
  const workspace = { id: 'ws-1', path: 'D:\\project', title: 'Project', sessionIds: ['new', 'old'] }
  const registry = { list: () => [workspace] }

  assert.equal(sessionCreatedAt({ header: { createdAt: 10_000 } }), 10_000)
  assert.equal(sessionCreatedAt({ header: { createdAt: '1970-01-01T00:00:01.000Z' } }), 1_000)

  const fresh = resolveEligibleWorkspace(registry, store, { id: 'new', header: { createdAt: 10_000 } })
  assert.equal(fresh.ok, true)
  assert.equal(fresh.workspace.id, 'ws-1')
  assert.equal(fs.existsSync(path.join(store.workspaceDir('ws-1'), 'memory', MEMORY_INDEX)), true)

  const old = resolveEligibleWorkspace(registry, store, { id: 'old', header: { createdAt: 9_999 } })
  assert.deepEqual(old, { ok: false, reason: 'before-install' })

  const ungrouped = resolveEligibleWorkspace(registry, store, {
    id: 'not-in-workspace',
    header: { createdAt: 20_000, cwd: 'D:\\project' },
  })
  assert.deepEqual(ungrouped, { ok: false, reason: 'no-workspace' })
  assert.equal(findWorkspaceForSession(registry, 'not-in-workspace'), undefined)
  assert.equal(findWorkspaceForSession(registry, 'new'), workspace)
  assert.deepEqual(
    resolveEligibleWorkspace(registry, store, { id: 'new', header: {} }),
    { ok: false, reason: 'no-created-at' },
  )
  assert.deepEqual(resolveEligibleWorkspace(registry, store, null), { ok: false, reason: 'no-session' })
})

test('workspace directory resolves from the default environment when workspace.path is absent', (t) => {
  const { store } = makeStore(t, () => 10_000)
  store.ensureState()
  const environment = { resources: [{ kind: 'dir', path: 'D:\\E\\dsh-play' }] }
  const registry = {
    list: () => [{
      id: 'ws-env',
      title: 'dsh-play',
      defaultEnvironmentId: 'env-1',
      createdAt: '2026-12-27T15:00:47.714Z',
      sessionIds: ['new'],
    }],
    environments: {
      mainDirectory: id => {
        if (id === 'env-1') return 'D:\\E\\dsh-play'
        throw new Error('unknown environment')
      },
      get: id => (id === 'env-1' ? environment : undefined),
    },
  }
  // Legacy shapes keep using workspace.path.
  assert.equal(workspaceDirectory(registry, { path: 'D:\\legacy' }), 'D:\\legacy')
  // New DSH workspaces resolve the main directory from their environment.
  assert.equal(workspaceDirectory(registry, { defaultEnvironmentId: 'env-1' }), 'D:\\E\\dsh-play')
  // The resource list is the fallback when mainDirectory is unavailable.
  assert.equal(
    workspaceDirectory({ environments: { get: id => (id === 'env-2' ? environment : undefined) } }, { defaultEnvironmentId: 'env-2' }),
    'D:\\E\\dsh-play',
  )
  // Missing/unknown environments degrade to no path instead of throwing.
  assert.equal(workspaceDirectory(registry, { defaultEnvironmentId: 'missing' }), '')
  assert.equal(workspaceDirectory(null, { defaultEnvironmentId: 'env-1' }), '')
  assert.equal(workspaceDirectory(registry, {}), '')
  // The workspace snapshot stores the resolved directory.
  const resolved = resolveEligibleWorkspace(registry, store, { id: 'new', header: { createdAt: 10_000 } })
  assert.equal(resolved.ok, true)
  const meta = JSON.parse(fs.readFileSync(path.join(store.workspaceDir('ws-env'), 'workspace.json'), 'utf8'))
  assert.equal(meta.path, 'D:\\E\\dsh-play')
})

test('memory tools use the same eligibility gate and return schema-shaped values', async (t) => {
  const { store } = makeStore(t, () => 10_000)
  store.ensureState()
  const workspace = { id: 'ws-tools', path: 'D:\\project', title: 'Project', sessionIds: ['new', 'old'] }
  const registry = { list: () => [workspace] }
  const tools = Object.fromEntries(
    createMemoryTools({ store, workspaceRegistry: registry }).map(tool => [tool.name, tool]),
  )
  const fresh = { agent: { session: { id: 'new', header: { createdAt: 10_000 } } } }
  const old = { agent: { session: { id: 'old', header: { createdAt: 9_999 } } } }

  await assert.rejects(() => tools.memory_list.execute({}, old), /inactive for sessions created before/)

  const saved = await tools.memory_save.execute({
    title: 'Tool CRUD test',
    content: 'Searchable tag content for tools',
    type: 'feedback',
    tags: ['check'],
  }, fresh)
  assert.equal(saved.action, 'created')

  const search = await tools.memory_search.execute({ query: 'Searchable' }, fresh)
  assert.equal(search.total, 1)
  assert.deepEqual(search.matches[0].tags, ['check'])
  assert.match(tools.memory_search.output.render({}, search)[0].text, /memory match/)

  const read = await tools.memory_read.execute({ id: saved.id }, fresh)
  assert.equal(read.content, 'Searchable tag content for tools')
  await assert.rejects(() => tools.memory_read.execute({ id: 'missing-id' }, fresh), /was not found/)

  const list = await tools.memory_list.execute({}, fresh)
  assert.equal(list.total, 1)
  assert.equal(list.memories[0].title, 'Tool CRUD test')

  const updated = await tools.memory_save.execute({
    id: saved.id,
    title: 'Tool CRUD test',
    content: 'Changed content for tools',
    type: 'project',
  }, fresh)
  assert.equal(updated.action, 'updated')
  assert.equal(updated.type, 'project')
})

test('assistant memory tools hide archived memories and refuse to read or restore them', async (t) => {
  let clock = 10_000
  const { store } = makeStore(t, () => clock)
  store.ensureState()
  const workspace = { id: 'ws-tools-archive', path: 'D:\\project', title: 'Project', sessionIds: ['new'] }
  const registry = { list: () => [workspace] }
  const fresh = { agent: { session: { id: 'new', header: { createdAt: 10_000 } }, model: { current: () => null } } }
  const tools = Object.fromEntries(
    createMemoryTools({ store, workspaceRegistry: registry }).map(tool => [tool.name, tool]),
  )
  clock += 1000
  const active = store.createMemory(workspace.id, {
    title: 'Active deployment rule',
    content: 'sharedphrase applies to active work.',
  })
  clock += 1000
  const old = store.createMemory(workspace.id, {
    title: 'Archived reply convention',
    content: 'sharedphrase old reply rule that must stay hidden.',
  })
  store.archiveMemory(workspace.id, old.id)

  const search = await tools.memory_search.execute({ query: 'sharedphrase' }, fresh)
  assert.deepEqual(search.matches.map(match => match.id), [active.id])
  assert.equal(search.matches.every(match => match.state === 'active'), true)
  assert.doesNotMatch(tools.memory_search.output.render({}, search)[0].text, /archived|Archived/)

  const list = await tools.memory_list.execute({}, fresh)
  assert.deepEqual(list.memories.map(memory => memory.id), [active.id])
  await assert.rejects(
    () => tools.memory_list.execute({ state: 'all' }, fresh),
    /Archived memories are only available in DSH Settings/,
  )
  await assert.rejects(
    () => tools.memory_list.execute({ state: 'archived' }, fresh),
    /Archived memories are only available in DSH Settings/,
  )
  await assert.rejects(() => tools.memory_read.execute({ id: old.id }, fresh), /is archived and cannot be read/)
  await assert.rejects(
    () => tools.memory_save.execute({ id: old.id, title: 'Archived reply convention', content: 'restore attempt' }, fresh),
    /cannot update or restore archived memories/,
  )
  await assert.rejects(
    () => tools.memory_save.execute({ title: 'Archived reply convention', content: 'duplicate attempt' }, fresh),
    /An archived memory uses the title/,
  )
  // The archived file is untouched, and manual tool CRUD still works for active memories.
  assert.equal(store.readMemory(workspace.id, old.id, { state: 'archived' }).content, 'sharedphrase old reply rule that must stay hidden.')
  const saved = await tools.memory_save.execute({ title: 'Fresh active note', content: 'manual save still works' }, fresh)
  assert.equal(saved.action, 'created')
  assert.equal(store.readMemory(workspace.id, saved.id).state, 'active')
})

test('memory files use frontmatter, are listed, searchable, updatable and deletable', (t) => {
  let clock = 1_000
  const { store } = makeStore(t, () => clock)
  const workspace = { id: 'ws-crud', path: 'D:\\project', title: 'Project', createdAt: '2026-01-01T00:00:00.000Z' }
  store.ensureState()
  store.ensureWorkspace(workspace)

  const created = store.createMemory(workspace.id, {
    title: 'Architecture decisions',
    content: '# Storage\n\nUse local Markdown files for workspace memory.',
    type: 'project',
    tags: ['Architecture', 'local', 'architecture'],
  }, { sessionId: 's-1' })
  assert.match(created.id, /^architecture-decisions-[0-9a-f]{8}$/)
  assert.deepEqual(created.tags, ['Architecture', 'local'])
  assert.equal(created.originSessionId, 's-1')
  assert.equal(created.createdAt, '1970-01-01T00:00:01.000Z')

  const file = path.join(store.memoryDir(workspace.id), `${created.id}.md`)
  const text = fs.readFileSync(file, 'utf8')
  assert.match(text, /^---\nname: "Architecture decisions"\n/)
  assert.match(text, /\nUse local Markdown files for workspace memory\.\n$/)

  const about = store.createMemory(workspace.id, {
    title: '中文检索样例',
    content: '本项目使用本地记忆文件，按工作区隔离。',
  })
  assert.ok(about.id)
  assert.equal(store.listMemories(workspace.id).length, 2)
  assert.equal(store.listMemories(workspace.id).some(memory => memory.id === about.id), true)

  const search = store.searchMemories(workspace.id, 'local Markdown')
  assert.equal(search.total, 1)
  assert.equal(search.matches[0].id, created.id)
  assert.match(search.matches[0].snippet, /local Markdown files/)
  assert.equal(store.searchMemories(workspace.id, '记忆文件').total, 1)
  assert.equal(store.searchMemories(workspace.id, 'Markdown', { type: 'feedback' }).total, 0)
  assert.equal(store.searchMemories(workspace.id, 'Markdown', { type: 'project' }).total, 1)
  assert.throws(() => store.searchMemories(workspace.id, '   '), /query must not be empty/)

  assert.throws(
    () => store.createMemory(workspace.id, { title: 'Architecture decisions', content: 'duplicate' }),
    (error) => error.code === 'DUPLICATE_TITLE' && error.memoryId === created.id,
  )

  clock = 2_000
  const updated = store.updateMemory(workspace.id, created.id, {
    title: 'Architecture decisions (revised)',
    content: 'Use local Markdown files with a generated index.',
    tags: ['architecture'],
  }, { sessionId: 's-2' })
  assert.equal(updated.createdAt, '1970-01-01T00:00:01.000Z')
  assert.equal(updated.updatedAt, '1970-01-01T00:00:02.000Z')
  assert.equal(updated.originSessionId, 's-1')
  assert.equal(store.readMemory(workspace.id, created.id).content, 'Use local Markdown files with a generated index.')
  assert.equal(store.readMemory(workspace.id, 'missing'), null)

  const index = store.readIndex(workspace.id)
  assert.match(index, /## Project/)
  assert.match(index, new RegExp('\\[' + created.id + '\\] Architecture decisions \\(revised\\)'))
  assert.equal(JSON.parse(fs.readFileSync(path.join(store.workspaceDir(workspace.id), 'index', 'entries.json'), 'utf8')).entries.length, 2)

  assert.equal(store.deleteMemory(workspace.id, about.id), true)
  assert.equal(store.deleteMemory(workspace.id, about.id), false)
  assert.equal(store.listMemories(workspace.id).length, 1)
  assert.doesNotMatch(store.readIndex(workspace.id), /中文检索样例/)
})

test('memory ids reject traversal and unsafe paths', () => {
  assert.equal(normalizeMemoryId('demo.md'), 'demo')
  assert.throws(() => normalizeMemoryId('../escape'), /path separator|safe path/)
  assert.throws(() => normalizeMemoryId(''), /non-empty/)
  assert.throws(() => normalizeMemoryId('a/b'), /path separator/)
})

test('session cursors round trip through state.json', (t) => {
  let clock = 100
  const { store } = makeStore(t, () => clock)
  assert.equal(store.getSessionCursor('s-1'), 0)
  clock = 200
  store.setSessionCursor('s-1', 12)
  assert.equal(store.getSessionCursor('s-1'), 12)
  assert.equal(JSON.parse(fs.readFileSync(store.statePath, 'utf8')).sessions['s-1'].cursor, 12)
  assert.throws(() => store.setSessionCursor('s-1', -1), /non-negative/)
})

test('the prompt context is a compact generated index and can be truncated', (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-prompt', path: 'D:\\project', title: 'Prompt Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const memory = store.createMemory(workspace.id, {
    title: 'Release convention',
    content: 'Always run the tests before tagging a release.',
  })
  const hidden = store.createMemory(workspace.id, {
    title: 'Version 0.1 retired convention',
    content: 'This old convention was archived and must not reach prompts.',
  })
  store.archiveMemory(workspace.id, hidden.id)

  const rendered = renderMemoryContext(store, workspace)
  assert.match(rendered, /## Workspace memory \(dsh-memory\)/)
  assert.match(rendered, /Prompt Project/)
  assert.match(rendered, new RegExp('\\[' + memory.id + '\\] \\(project\\) Release convention'))
  assert.match(rendered, /\(weight 100%, updated \d{4}-\d{2}-\d{2}\)/)
  assert.match(rendered, /memory_search/)
  assert.match(rendered, /Never store passwords/i)
  assert.match(rendered, /memory_save immediately/)
  assert.match(rendered, /even when the message is short/i)
  assert.doesNotMatch(rendered, /Version 0\.1 retired convention/)
  assert.doesNotMatch(rendered, /still searchable|archived memories are searchable/i)

  const short = renderMemoryContext(store, workspace, { maxChars: 300 })
  assert.match(short, /index truncated/)
  assert.ok(short.length < rendered.length + 500)
})

test('transcripts include direct user and assistant text but not synthetic context', () => {
  const events = [
    userEvent('Please remember the release convention.'),
    { type: 'user/message', data: { role: 'user', source: { kind: 'system' }, content: [{ type: 'text', text: 'injected' }] } },
    assistantEvent('I will remember it.'),
    { type: 'tool/call', data: { arguments: { text: 'ignored' } } },
    { type: 'assistant/message', data: { message: { content: [{ type: 'image' }] } } },
  ]
  const transcript = extractTranscript(events)
  assert.match(transcript, /^USER:\nPlease remember/)
  assert.match(transcript, /ASSISTANT:\nI will remember it\./)
  assert.doesNotMatch(transcript, /injected|ignored/)
  assert.equal(extractTranscript(undefined), '')
  assert.equal(hasExplicitRememberRequest([userEvent('Please remember the release convention.')]), true)
  assert.equal(hasExplicitRememberRequest([userEvent('请记住这个约定')]), true)
  assert.equal(hasExplicitRememberRequest([assistantEvent('I will remember it.')]), false)
  assert.equal(hasExplicitRememberRequest([userEvent('hello there')]), false)

  const long = 'a'.repeat(1_000)
  const clamped = clampTranscript(long, 200)
  assert.ok(clamped.length <= 200)
  assert.match(clamped, /older transcript omitted/)
  assert.equal(clampTranscript('short', 200), 'short')
})

test('model answers are parsed defensively', () => {
  const parsed = parseSummaryResponse('```json\n[{"title":"A","content":"body","type":"reference","tags":["x","x"]}]\n```')
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].type, 'reference')
  assert.deepEqual(parsed[0].tags, ['x'])
  assert.equal(parseSummaryResponse('{"memories":[{"title":"B","content":"text","type":"bogus"}]}')[0].type, 'project')
  assert.deepEqual(parseSummaryResponse('[]'), [])
  assert.throws(() => parseSummaryResponse('hello'), /JSON array/)
  assert.throws(() => parseSummaryResponse(''), /empty/)
  assert.equal(parseSummaryResponse(JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ title: 't' + i, content: 'body' })))).length, 8)
  assert.equal(parseSummaryResponse('[{"title":"","content":"x"},{"title":"valid","content":"ok"}]').length, 1)
})

test('summary messages include the index, existing memories and transcript', () => {
  const messages = buildSummaryMessages('# index', 'USER:\nhello', [
    { id: 'm-1', title: 'One', type: 'project', tags: [], description: 'first', content: 'full' },
  ])
  assert.equal(messages.length, 2)
  assert.equal(messages[0].role, 'system')
  assert.match(messages[1].content, /CURRENT MEMORY INDEX:\n# index/)
  assert.match(messages[1].content, /### id: m-1/)
  assert.match(messages[1].content, /NEW TRANSCRIPT:\nUSER:\nhello/)
  assert.match(messages[0].content, /Archived and deleted memories are hidden/)
  assert.match(messages[0].content, /must never become new memories/)
})

test('summary items create, revise by id, and merge duplicate titles', (t) => {
  let clock = 1_000
  const { store } = makeStore(t, () => clock)
  const workspace = { id: 'ws-apply', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const first = store.createMemory(workspace.id, { title: 'Existing note', content: 'old content' })

  clock = 2_000
  const result = applySummaryItems(store, workspace.id, [
    { title: 'Fresh note', content: 'fresh content', description: 'fresh', type: 'reference', tags: ['new'] },
    { title: 'Existing note', content: 'appended content', description: 'dup', type: 'project', tags: ['dup'] },
    { id: first.id, title: 'Existing note', content: 'rewritten content', description: 'rewrite', type: 'project', tags: [] },
  ], 's-summary')

  assert.deepEqual({ created: result.created, updated: result.updated }, { created: 1, updated: 2 })
  assert.deepEqual(result.errors, [])
  assert.equal(store.listMemories(workspace.id).length, 2)
  assert.equal(store.readMemory(workspace.id, first.id).content, 'rewritten content')
  assert.equal(store.listMemories(workspace.id).filter(item => item.title === 'Existing note').length, 1)
  const fresh = store.listMemories(workspace.id).find(item => item.title === 'Fresh note')
  assert.equal(fresh.originSessionId, 's-summary')
  assert.equal(fresh.description, 'fresh')
})

test('summary items never recreate archived or deleted memories by id or title', (t) => {
  let clock = 1_000
  const { store } = makeStore(t, () => clock)
  const workspace = { id: 'ws-apply-archive', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const kept = store.createMemory(workspace.id, { title: 'Current rule', content: 'active content' })
  const old = store.createMemory(workspace.id, {
    title: 'Archived preference',
    content: 'old archived content that must not come back',
    type: 'feedback',
  })
  store.archiveMemory(workspace.id, old.id)

  clock = 2_000
  const result = applySummaryItems(store, workspace.id, [
    { id: old.id, title: 'Archived preference', content: 'restored through id', description: 'x', type: 'feedback', tags: [] },
    { title: 'Archived preference', content: 'recreated through duplicate title', description: 'x', type: 'feedback', tags: [] },
    { id: 'deleted-note-12345678', title: 'Deleted note', content: 'recreated through deleted id', description: 'x', type: 'project', tags: [] },
  ], 's-recall')

  assert.deepEqual({ created: result.created, updated: result.updated, skipped: result.skipped }, { created: 0, updated: 0, skipped: 3 })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id), [kept.id])
  const archived = store.readMemory(workspace.id, old.id, { state: 'archived' })
  assert.equal(archived.content, 'old archived content that must not come back')
})

test('summarizeSession skips short or up-to-date sessions without requesting a model call', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-skip', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  let calls = 0
  const llm = {
    async prepareCall() {
      calls += 1
      throw new Error('must not prepare a call')
    },
  }
  const modelSelection = { provider: 'deepseek', model: 'deepseek-chat' }

  const short = await summarizeSession({
    store, workspace, llm, modelSelection,
    cursor: 0, session: { id: 's-api', seq: 1, readEvents: async () => [userEvent('hi')] },
  })
  assert.equal(short.status, 'too-short')
  assert.equal(store.getSessionCursor('s-api'), 0)

  const upToDate = await summarizeSession({
    store, workspace, llm, modelSelection,
    cursor: 3, session: { id: 's-api', seq: 3, readEvents: async () => { throw new Error('must not read') } },
  })
  assert.equal(upToDate.status, 'up-to-date')
  assert.equal(calls, 0)
})

test('summary skip rules separate recall turns, manual saves, and mixed work turns', () => {
  const lookup = { type: 'tool/call', data: { name: 'memory_list', arguments: '{}' } }
  const search = { type: 'tool/call', data: { name: 'memory_search', arguments: '{}' } }
  const read = { type: 'tool/call', data: { name: 'memory_read', arguments: '{}' } }
  const save = { type: 'tool/call', data: { name: 'memory_save', arguments: '{}' } }
  const edit = { type: 'tool/call', data: { name: 'edit_file', arguments: '{}' } }

  assert.equal(summarySkipReason([userEvent('回忆一下，在这个工作区，我对你有什么要求？'), assistantEvent('你之前要求……')]), 'recall-question')
  assert.equal(summarySkipReason([userEvent('What did I ask you to remember?'), assistantEvent('You asked...')]), 'recall-question')
  assert.equal(summarySkipReason([userEvent('你还记得我的偏好吗'), assistantEvent('记得')]), 'recall-question')
  assert.equal(summarySkipReason([userEvent('你还记得吗？'), lookup, assistantEvent('旧记忆')]), 'memory-lookup-turn')
  assert.equal(summarySkipReason([userEvent('看看你的记忆'), lookup, search, read, assistantEvent('旧记忆')]), 'memory-lookup-turn')
  assert.equal(summarySkipReason([userEvent('请记住：发布前运行全部测试。'), save, assistantEvent('已保存。')]), 'manual-save-turn')
  assert.equal(summarySkipReason([userEvent('请记住：发布前运行全部测试。')]), null)

  // A normal implementation turn that merely consults memory plus another tool
  // still summarizes; the summarizer prompt handles any recited old facts.
  assert.equal(summarySkipReason([userEvent('继续实现导出功能并沿用现有样式。'), search, edit, assistantEvent('已完成。')]), null)
  // A recall question that also invokes memory_search is a pure memory-tool
  // lookup turn; either skip reason keeps the recitation out of summaries.
  assert.equal(summarySkipReason([userEvent('So can you recall what I asked you?'), search]), 'memory-lookup-turn')
})

test('summarizeSession skips recall and memory-tool turns, advances the cursor, and creates nothing', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-recall-skip', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const old = store.createMemory(workspace.id, {
    title: 'Temporary preference',
    content: 'The user previously liked a temporary reply style.',
    type: 'feedback',
  })
  store.deleteMemory(workspace.id, old.id)
  let calls = 0
  const llm = {
    async prepareCall() {
      calls += 1
      throw new Error('model must not be called for skipped turns')
    },
  }
  const modelSelection = { provider: 'deepseek', model: 'deepseek-chat' }
  let next = 0
  const run = async events => {
    next += 1
    const id = `s-skip-${next}`
    const result = await summarizeSession({
      store,
      workspace,
      cursor: 0,
      llm,
      modelSelection,
      session: { id, seq: events.length, readEvents: async () => events },
    })
    assert.equal(store.getSessionCursor(id), events.length)
    return result
  }
  const lookup = { type: 'tool/call', data: { name: 'memory_list', arguments: JSON.stringify({ state: 'all' }) } }
  const search = { type: 'tool/call', data: { name: 'memory_search', arguments: JSON.stringify({ query: 'requirement' }) } }
  const save = { type: 'tool/call', data: { name: 'memory_save', arguments: JSON.stringify({ title: 'New note', content: 'Fresh fact' }) } }

  const recall = await run([
    userEvent('回忆一下，在这个工作区，我对你有什么要求？'),
    assistantEvent('你之前要求：所有回复结尾都要加“爱你”。'),
  ])
  assert.equal(recall.status, 'skipped')
  assert.equal(recall.reason, 'recall-question')

  const lookupTurn = await run([
    userEvent('把之前保存的记忆都读一遍'),
    lookup,
    search,
    assistantEvent('你之前的要求是结尾加“爱你”。'),
  ])
  assert.equal(lookupTurn.status, 'skipped')
  assert.equal(lookupTurn.reason, 'memory-lookup-turn')

  const manualSave = await run([
    userEvent('请记住：发布前必须跑全部测试。'),
    save,
    assistantEvent('好的，已保存。'),
  ])
  assert.equal(manualSave.status, 'skipped')
  assert.equal(manualSave.reason, 'manual-save-turn')

  const englishRecall = await run([
    userEvent('Wait, what did I ask you to remember earlier?'),
    assistantEvent('You asked me to end every reply with “love you”.'),
  ])
  assert.equal(englishRecall.status, 'skipped')
  assert.equal(englishRecall.reason, 'recall-question')

  assert.equal(calls, 0)
  assert.equal(store.listMemories(workspace.id).length, 0)
  assert.equal(store.listArchivedMemories(workspace.id).length, 0)
  assert.equal(store.listAllMemories(workspace.id).length, 0)
})

test('summarizeSession sends only active memories and ignores archived ids or titles from the model', async (t) => {
  let clock = 1_000
  const { store } = makeStore(t, () => clock)
  const workspace = { id: 'ws-summary-archive', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const old = store.createMemory(workspace.id, {
    title: 'Archived reply rule',
    content: 'old archived content that must stay out of summaries',
    description: 'old archived description',
    type: 'feedback',
  })
  store.archiveMemory(workspace.id, old.id)

  let seenPrompt = ''
  let calls = 0
  const llm = {
    async prepareCall(config) {
      calls += 1
      return {
        config: { ...config },
        async *stream(options) {
          seenPrompt = `${options.system}\n${options.messages[0].content[0].text}`
          const answer = JSON.stringify([
            { id: old.id, title: 'Archived reply rule', content: 'restored via id', type: 'feedback', tags: [] },
            { title: 'Archived reply rule', content: 'restored via title', type: 'feedback', tags: [] },
            { title: 'Fresh release rule', description: 'New rule from this turn.', content: 'Releases now require a changelog entry.', type: 'project', tags: ['release'] },
          ])
          yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const events = [
    userEvent('New decision for this project: every release now requires a changelog entry. Please follow this from now on.'),
    assistantEvent('Understood. I will require a changelog entry for every future release.'),
  ]
  const result = await summarizeSession({
    store,
    workspace,
    llm,
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    session: { id: 's-summary-archive', seq: 2, readEvents: async () => events },
  })

  assert.equal(calls, 1)
  assert.equal(result.status, 'saved')
  assert.deepEqual({ created: result.created, updated: result.updated, skipped: result.skipped }, { created: 1, updated: 0, skipped: 2 })
  assert.deepEqual(result.errors, [])
  assert.equal(seenPrompt.includes(old.id), false)
  assert.equal(seenPrompt.includes('Archived reply rule'), false)
  assert.equal(seenPrompt.includes('old archived content'), false)
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.title), ['Fresh release rule'])
  assert.equal(store.readMemory(workspace.id, old.id, { state: 'archived' }).content, 'old archived content that must stay out of summaries')
  assert.equal(store.getSessionCursor('s-summary-archive'), 2)
})

test('a short explicit remember request bypasses the summary threshold', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-explicit-remember', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const events = [userEvent('请记住：发布前必须运行 npm test。'), assistantEvent('好的，已记住。')]
  assert.ok(extractTranscript(events).length < MIN_TRANSCRIPT_CHARS)

  let calls = 0
  const llm = {
    async prepareCall(config) {
      calls += 1
      return {
        config: { ...config },
        async *stream() {
          yield {
            type: 'block-end',
            index: 0,
            block: {
              type: 'text',
              text: JSON.stringify([{ title: 'Short explicit remember', content: 'Run npm test before release.', type: 'feedback' }]),
            },
          }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }

  const result = await summarizeSession({
    store,
    workspace,
    llm,
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    session: { id: 's-explicit-remember', seq: 2, readEvents: async () => events },
  })
  assert.equal(result.status, 'saved')
  assert.equal(calls, 1)
  assert.equal(store.getSessionCursor('s-explicit-remember'), 2)
  assert.equal(store.listMemories(workspace.id).length, 1)
})

test('plugin config keeps session-model summaries with no custom chat endpoint', () => {
  const config = PluginConfig({})
  assert.equal(config.autoSummarize.get(), true)
  assert.equal('summarySource' in config, false)
  assert.equal('baseUrl' in config, false)
  assert.equal('model' in config, false)
  assert.equal('embeddingBaseUrl' in config, true)
  assert.equal(config.embeddingProvider.get(), 'none')
  assert.equal(config.memoryCycleDays.get(), 14)
  assert.equal(config.reviewBackFraction.get(), 0.25)
})

test('summarizeSession asks the session LLM by default and advances the cursor after saving', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-session-model', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const answer = JSON.stringify([{
    title: 'Session model summary',
    description: 'A durable fact from the session model.',
    type: 'project',
    content: 'Releases require a green test run.',
    tags: ['release'],
  }])
  let seenConfig = null
  let seenOptions = null
  const llm = {
    async prepareCall(config, signal) {
      seenConfig = config
      assert.equal(signal?.aborted, false)
      return {
        config: { ...config },
        async *stream(options) {
          seenOptions = options
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'text-delta', index: 0, text: 'partial' }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const session = {
    id: 's-session-model',
    seq: 2,
    readEvents: async (from, to) => {
      assert.equal(from, 0)
      assert.equal(to, 2)
      return [
        userEvent('Remember that releases require a green test run. '.repeat(5)),
        assistantEvent('Noted — I will follow the release convention.'),
      ]
    },
  }
  const result = await summarizeSession({
    store,
    workspace,
    session,
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    llm,
  })
  assert.equal(result.status, 'saved')
  assert.deepEqual(seenConfig, { provider: 'deepseek', model: 'deepseek-chat' })
  assert.equal(seenOptions.provider, 'deepseek')
  assert.equal(seenOptions.model, 'deepseek-chat')
  assert.match(seenOptions.system, /long-term memory/)
  assert.equal(seenOptions.messages[0].role, 'user')
  assert.equal(seenOptions.messages[0].content[0].type, 'text')
  assert.match(seenOptions.messages[0].content[0].text, /green test run/)
  assert.equal(store.getSessionCursor('s-session-model'), 2)
  assert.equal(store.listMemories(workspace.id).length, 1)
  assert.equal(store.listMemories(workspace.id)[0].title, 'Session model summary')
})

test('a session-model stream error leaves the summary cursor unchanged', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-session-fail', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  const session = {
    id: 's-session-fail',
    seq: 2,
    readEvents: async () => [userEvent('x'.repeat(200)), assistantEvent('y'.repeat(50))],
  }
  const llm = {
    async prepareCall(config) {
      return {
        config,
        async *stream() {
          yield { type: 'finish', reason: { kind: 'error', failure: { message: 'provider quota exceeded' } } }
        },
      }
    },
  }
  await assert.rejects(() => summarizeSession({
    store,
    workspace,
    session,
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    llm,
  }), /provider quota exceeded/)
  assert.equal(store.getSessionCursor('s-session-fail'), 0)
})

test('session summaries skip when the session has no model selection', async (t) => {
  const { store } = makeStore(t)
  const workspace = { id: 'ws-no-model', path: 'D:\\project', title: 'Project', sessionIds: [] }
  store.ensureState()
  store.ensureWorkspace(workspace)
  let calls = 0
  const result = await summarizeSession({
    store,
    workspace,
    session: {
      id: 's-no-model',
      seq: 2,
      readEvents: async () => [userEvent('x'.repeat(200)), assistantEvent('y'.repeat(50))],
    },
    cursor: 0,
    llm: {
      async prepareCall() {
        calls += 1
        throw new Error('must not prepare a call')
      },
    },
  })
  assert.equal(result.status, 'no-session-model')
  assert.equal(calls, 0)
  assert.equal(store.getSessionCursor('s-no-model'), 0)
})

test('the manifest is a DSH bundle with a client half and the expected locale/icon exports', () => {
  const packageJson = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(packageJson.name, '@rgdsgz/dsh-memory')
  assert.equal(packageJson.type, 'module')
  assert.equal(packageJson.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(packageJson.dsh.client.platform, 'web')
  assert.equal(packageJson.exports['./client'], './client.js')
  assert.equal(packageJson.engines.dsh, '>=0.0.0-0 <=0.4.1-alpha.2')
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(clientSource, new RegExp(`id: ['"]${packageJson.name.replace('/', '\\/')}['"]`))
  const patch = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /id: dsh-memory/)
  assert.match(patch, /name: '@rgdsgz\/dsh-memory'/)
})

test('the workspace refresh button reloads the memory list, not only workspace metadata', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(clientSource, /async function refreshMemoryData\(\)[\s\S]*?setRequestTick\(value => value \+ 1\)[\s\S]*?await loadWorkspaces\(workspaceId\)/)
  assert.match(clientSource, /onClick: \(\) => \{ void refreshMemoryData\(\) \},\s*\}, t\('refresh'\)\)/)
  assert.doesNotMatch(clientSource, /onClick: \(\) => \{ void loadWorkspaces\(workspaceId \|\| undefined\) \},\s*\}, t\('refresh'\)\)/)
})

test('native select controls and option popups use opaque DSH theme colors', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(clientSource, /const selectStyle = \{[\s\S]*?color: 'var\(--dsw-alias-label-primary, CanvasText\)'[\s\S]*?background: 'var\(--dsw-alias-bg-layer-3, Canvas\)'/)
  assert.match(clientSource, /const optionStyle = \{[\s\S]*?color: 'var\(--dsw-alias-label-primary, CanvasText\)'[\s\S]*?background: 'var\(--dsw-alias-bg-layer-3, Canvas\)'/)
  // The workspace pickers (settings and dashboard hero) are searchable
  // comboboxes instead of native selects; the remaining selects are filters,
  // sorters, and the memory supplement workspace/provider/model fields.
  assert.equal((clientSource.match(/h\('select'/g) || []).length, 11)
  assert.equal((clientSource.match(/style: selectStyle/g) || []).length, 11)
  assert.equal((clientSource.match(/h\('option'/g) || []).length, 20)
  assert.equal((clientSource.match(/style: optionStyle/g) || []).length, 20)
})

test('memory dashboard requires a workspace selection and draws the star-map topology with a per-memory curve', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(clientSource, /requestJson\(`\/dashboard\?workspaceId=\$\{encodeURIComponent\(dashboardWorkspaceId\)\}`\)/)
  assert.match(clientSource, /dashboardWorkspaceId/)
  assert.match(clientSource, /function renderTopologySvg\(topo, selectedId, coreName, corePath\)/)
  // renderTopologySvg is a nested helper with its own scope: everything it
  // needs from the selected workspace must arrive as an argument. Referencing
  // renderDashboard locals crashed the real dashboard as soon as a workspace
  // with memories was selected.
  const topoFn = clientSource.slice(
    clientSource.indexOf('function renderTopologySvg('),
    clientSource.indexOf('function renderTooltip('),
  )
  assert.ok(topoFn.length > 0)
  assert.doesNotMatch(topoFn, /\bselectedProject\b/)
  assert.doesNotMatch(topoFn, /\bwsName\b/)
  assert.match(topoFn, /\bcoreName\b/)
  assert.match(topoFn, /\bcorePath\b/)
  // DSH session ids share the "session-" prefix; labels must show a unique
  // short piece instead of the identical prefix for every session.
  assert.match(clientSource, /function dashboardSessionShort\(id\) \{[\s\S]*?startsWith\('session-'\)[\s\S]*?\.slice\(0, 8\)/)
  assert.match(clientSource, /function renderTooltip\(node, wsName\)/)
  assert.match(clientSource, /function renderCurveSvg\(memory, cycleMs\)/)
  assert.match(clientSource, /function buildDashboardTopology/)
  assert.match(clientSource, /className: 'dshm-topo-tip'/)
  assert.match(clientSource, /dashboardCurveAria/)
  assert.match(clientSource, /dshm-dash-detail/)
  assert.match(clientSource, /DASHBOARD_CSS/)
})

test('memory UI keeps the list and editor visible while switching memories', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const openMemory = clientSource.match(/async function openMemory\(id\) \{[\s\S]*?\n          \}/)[0]
  assert.match(openMemory, /setPendingDetailId\(id\)/)
  assert.doesNotMatch(openMemory, /setDetail\(null\)/)
  assert.match(openMemory, /if \(workspaceRef\.current !== wsId \|\| requestId !== detailRequestRef\.current\) return/)
  assert.match(openMemory, /if \(workspaceRef\.current === wsId && requestId === detailRequestRef\.current\) setDetailLoading\(false\)/)

  // A refresh keeps the previous list mounted instead of replacing it with
  // the loading placeholder; only the first load shows the placeholder.
  assert.match(clientSource, /else if \(listLoading && !listLoaded\) \{\s*listBody = h\('div', \{ style: s\.note \}, t\('listLoading'\)\)/)
  assert.doesNotMatch(clientSource, /else if \(listLoading\) \{\s*listBody = h\('div', \{ style: s\.note \}, t\('listLoading'\)\)/)
  assert.match(clientSource, /listLoading && listLoaded \? `\$\{tf\('selectedCount'/)

  // Stale workspace refreshes must not switch the selection back.
  assert.match(clientSource, /const seq = \+\+wsLoadSeqRef\.current/)
  assert.match(clientSource, /if \(seq !== wsLoadSeqRef\.current\) return/)
  assert.match(clientSource, /if \(previous && list\.some\(item => item\.id === previous\)\) return previous/)
  // Per-workspace request handlers only clear busy/error state of the
  // workspace that started the request.
  assert.equal((clientSource.match(/if \(workspaceRef\.current === wsId\) setBusyAction\(''\)/g) || []).length, 7)
  assert.equal((clientSource.match(/if \(workspaceRef\.current === wsId\) setActionError/g) || []).length, 6)
  assert.equal((clientSource.match(/if \(workspaceRef\.current === wsId\) setBatchError/g) || []).length, 1)
})

test('memory UI exposes batch actions and sends them through one endpoint', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const runBatch = clientSource.match(/async function runBatch\(action\) \{[\s\S]*?\n          \}/)[0]
  assert.match(runBatch, /requestJson\('\/memories\/batch'/)
  assert.match(runBatch, /const wsId = workspaceId/)
  assert.match(runBatch, /if \(workspaceRef\.current !== wsId\) return/)
  assert.match(clientSource, /\[\['archive', 'batchArchive'\], \['pin', 'batchPin'\], \['unpin', 'batchUnpin'\]\]/)
  // The settings browser lists active memories only, so batch restore is no
  // longer offered there (archived memories are restored from the archive).
  assert.doesNotMatch(clientSource, /\[\['archive', 'batchArchive'\], \['restore', 'batchRestore'\]/)
  assert.match(clientSource, /onClick: exportSelected,\s*\}, busyAction === 'export' \? t\('exporting'\) : tf\('batchExport'/)
  assert.match(clientSource, /onClick: \(\) => \{ void runBatch\('delete'\) \}/)
  // Batch buttons are enabled and counted per applicable action, and both
  // successes and failures render inside the batch toolbar instead of below
  // the whole card where long lists would push them off-screen.
  assert.match(runBatch, /const chosen = listMemories\.filter\(memory => selected\.has\(memory\.id\)\)/)
  assert.match(runBatch, /const ids = chosen\.filter\(applicable\)\.map\(memory => memory\.id\)/)
  assert.match(clientSource, /archive: selectedMemories\.filter\(memory => memory\.state !== 'archived'\)/)
  assert.match(clientSource, /restore: selectedMemories\.filter\(memory => memory\.state === 'archived'\)/)
  assert.match(clientSource, /pin: selectedMemories\.filter\(memory => memory\.pinned !== true\)/)
  assert.match(clientSource, /unpin: selectedMemories\.filter\(memory => memory\.pinned === true\)/)
  assert.match(clientSource, /const count = applicable\[action\]\.length/)
  assert.match(clientSource, /const disabled = busyAction !== '' \|\| count === 0/)
  assert.match(clientSource, /setBatchNotice\(tf\(noticeKeys\[action\], \{ count: succeeded\.length \}\)\)/)
  assert.match(clientSource, /setBatchError\(tf\('batchFailed'/)
  assert.match(clientSource, /role: 'group',\s*'aria-label': t\('batchGroupLabel'\)/)
  assert.match(clientSource, /role: batchError \? 'alert' : 'status'/)
  const enStart = clientSource.indexOf('en: {')
  const zhStart = clientSource.indexOf('zh: {')
  assert.ok(enStart >= 0 && zhStart > enStart)
  const enBlock = clientSource.slice(enStart, zhStart)
  const zhBlock = clientSource.slice(zhStart)
  for (const key of ['batchHint', 'batchGroupLabel', 'batchArchive', 'batchRestore', 'batchPin', 'batchUnpin', 'batchExport', 'batchDelete', 'confirmDeleteBatch', 'batchDeleted', 'batchArchived', 'batchRestored', 'batchPinned', 'batchUnpinned', 'batchFailed']) {
    assert.match(enBlock, new RegExp(`\\b${key}:`), `missing en copy for ${key}`)
    assert.match(zhBlock, new RegExp(`\\b${key}:`), `missing zh copy for ${key}`)
  }
})
