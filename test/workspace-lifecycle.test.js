import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'

import { MemoryStore } from '../lib/store.js'
import { API_PREFIX, createMemoryApiHandler } from '../lib/web.js'
import { createMemoryTools } from '../lib/tools.js'
import { eligibilityMessage, resolveEligibleWorkspace } from '../lib/context.js'
import { summarizeSession } from '../lib/summarizer.js'
import { loadClient } from './helpers/client-harness.mjs'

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

function makeStore(t, now = () => 10_000) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-memory-lifecycle-'))
  t.after(() => removeTree(rootDir))
  return { rootDir, store: new MemoryStore({ rootDir, now }) }
}

function makeWorkspace(id, title, extra = {}) {
  return { id, title, path: `D:\\${id}`, sessionIds: [], ...extra }
}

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

test('workspace flags persist, archiving is idempotent, and deleting removes only memory data', (t) => {
  let clock = 1_700_000_000_000
  const { rootDir, store } = makeStore(t, () => clock)
  const workspace = makeWorkspace('ws-life', 'Lifecycle Project')
  store.ensureState()
  store.ensureWorkspace(workspace)
  const keep = store.createMemory(workspace.id, { title: 'Keep me', content: 'active rule' })
  const archived = store.createMemory(workspace.id, { title: 'Archived one', content: 'old rule' })
  store.archiveMemory(workspace.id, archived.id)

  // A fresh workspace is neither archived nor deleted.
  assert.equal(store.isWorkspaceArchived(workspace.id), false)
  assert.equal(store.isWorkspaceDeleted(workspace.id), false)
  assert.equal(store.stats(workspace.id).archivedCount, 1)

  clock += 1000
  const first = store.archiveWorkspace(workspace.id)
  assert.equal(first.changed, true)
  assert.equal(first.archivedAt, new Date(clock).toISOString())
  assert.equal(store.isWorkspaceArchived(workspace.id), true)
  assert.equal(store.isWorkspaceDeleted(workspace.id), false)

  clock += 1000
  const second = store.archiveWorkspace(workspace.id)
  assert.equal(second.changed, false)
  assert.equal(second.archivedAt, first.archivedAt, 're-archiving must keep the original archive time')
  assert.equal(store.listMemories(workspace.id).length, 1)

  // Flags survive a reload of state.json.
  const reloaded = new MemoryStore({ rootDir, now: () => clock })
  reloaded.ensureState()
  assert.equal(reloaded.isWorkspaceArchived(workspace.id), true)
  assert.equal(reloaded.workspaceFlags(workspace.id).archivedAt, first.archivedAt)
  assert.deepEqual(reloaded.workspaceFlags('ws-unknown'), { archivedAt: '', deletedAt: '' })

  // Unarchiving brings the workspace back but never revives individually archived memories.
  const restored = reloaded.restoreWorkspace(workspace.id)
  assert.equal(restored.restored, true)
  assert.equal(reloaded.isWorkspaceArchived(workspace.id), false)
  assert.deepEqual(reloaded.listMemories(workspace.id).map(memory => memory.id), [keep.id])
  assert.deepEqual(reloaded.listArchivedMemories(workspace.id).map(memory => memory.id), [archived.id])
  assert.equal(reloaded.restoreWorkspace(workspace.id).restored, false)

  reloaded.archiveWorkspace(workspace.id)
  clock += 1000
  const removed = reloaded.deleteWorkspace(workspace.id)
  assert.equal(removed.removed, 2)
  assert.equal(removed.deletedAt, new Date(clock).toISOString())
  assert.equal(fs.existsSync(reloaded.workspaceDir(workspace.id)), false)
  assert.equal(reloaded.isWorkspaceDeleted(workspace.id), true)
  assert.equal(reloaded.isWorkspaceArchived(workspace.id), false)
  assert.equal(reloaded.restoreWorkspace(workspace.id).restored, false)
  assert.throws(() => reloaded.archiveWorkspace(workspace.id), /was not found/)

  const state = JSON.parse(fs.readFileSync(path.join(rootDir, 'state.json'), 'utf8'))
  assert.equal(state.workspaces[workspace.id].archivedAt ?? '', '')
  assert.equal(state.workspaces[workspace.id].deletedAt, removed.deletedAt)

  // The tombstone is cleared as soon as new memory is produced for the workspace.
  const fresh = reloaded.createMemory(workspace.id, { title: 'Fresh start', content: 'after delete' })
  assert.equal(reloaded.isWorkspaceDeleted(workspace.id), false)
  assert.deepEqual(reloaded.listMemories(workspace.id).map(memory => memory.id), [fresh.id])
  assert.deepEqual(reloaded.listArchivedMemories(workspace.id), [])
})

test('assistant context, tools and summaries pause for an archived workspace', async (t) => {
  const { store } = makeStore(t)
  const workspace = makeWorkspace('ws-pause', 'Pause Project', { sessionIds: ['s-pause'] })
  store.ensureState()
  store.ensureWorkspace(workspace)
  const registry = { list: () => [workspace] }
  const session = { id: 's-pause', header: { createdAt: 10_000 } }
  const context = { agent: { session, model: { current: () => null } } }
  const tools = Object.fromEntries(createMemoryTools({ store, workspaceRegistry: registry }).map(tool => [tool.name, tool]))
  const saved = await tools.memory_save.execute({ title: 'Pause check', content: 'Pausable rule' }, context)
  assert.equal(saved.action, 'created')

  store.archiveWorkspace(workspace.id)
  assert.deepEqual(resolveEligibleWorkspace(registry, store, session), { ok: false, reason: 'workspace-archived' })
  assert.match(eligibilityMessage('workspace-archived'), /archived/i)

  await assert.rejects(() => tools.memory_list.execute({}, context), /archived/i)
  await assert.rejects(() => tools.memory_search.execute({ query: 'Pausable' }, context), /archived/i)
  await assert.rejects(() => tools.memory_read.execute({ id: saved.id }, context), /archived/i)
  await assert.rejects(() => tools.memory_save.execute({ title: 'Blocked', content: 'must not be written' }, context), /archived/i)
  assert.deepEqual(store.listMemories(workspace.id).map(memory => memory.id), [saved.id])

  // The automatic summarizer does not read the transcript or call the model.
  let prepareCalls = 0
  let readCalls = 0
  const result = await summarizeSession({
    store,
    workspace,
    session: {
      id: 's-pause',
      seq: 2,
      readEvents: async () => {
        readCalls += 1
        return [userEvent('x'.repeat(200)), assistantEvent('y'.repeat(50))]
      },
    },
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    llm: {
      async prepareCall() {
        prepareCalls += 1
        throw new Error('must not prepare a call')
      },
    },
  })
  assert.equal(result.status, 'archived')
  assert.equal(result.cursor, 0)
  assert.equal(prepareCalls, 0)
  assert.equal(readCalls, 0)
  assert.equal(store.getSessionCursor('s-pause'), 0)

  // Restoring resumes context, tools and summaries.
  store.restoreWorkspace(workspace.id)
  assert.equal(resolveEligibleWorkspace(registry, store, session).ok, true)
  const listed = await tools.memory_list.execute({}, context)
  assert.deepEqual(listed.memories.map(memory => memory.id), [saved.id])
  const again = await tools.memory_save.execute({ title: 'After restore', content: 'works again' }, context)
  assert.equal(again.action, 'created')
})

test('archiving during the summary model call writes nothing and keeps the cursor', async (t) => {
  const { store } = makeStore(t)
  const workspace = makeWorkspace('ws-race', 'Race Project')
  store.ensureState()
  store.ensureWorkspace(workspace)
  const answer = JSON.stringify([{
    title: 'Late summary',
    description: 'Written while the workspace was being archived.',
    type: 'project',
    content: 'This must never be stored.',
    tags: ['race'],
  }])
  const llm = {
    async prepareCall(config) {
      return {
        config: { ...config },
        async *stream() {
          yield { type: 'block-start', index: 0, blockType: 'text' }
          store.archiveWorkspace(workspace.id)
          yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  const result = await summarizeSession({
    store,
    workspace,
    session: {
      id: 's-race',
      seq: 2,
      readEvents: async () => [userEvent('Remember that this must never be stored. '.repeat(6)), assistantEvent('Noted.')],
    },
    cursor: 0,
    modelSelection: { provider: 'deepseek', model: 'deepseek-chat' },
    llm,
  })
  assert.equal(result.status, 'archived')
  assert.equal(result.cursor, 0)
  assert.equal(store.getSessionCursor('s-race'), 0)
  assert.deepEqual(store.listMemories(workspace.id), [])
  assert.deepEqual(store.listArchivedMemories(workspace.id), [])
})

test('web API hides archived, deleted and unnamed empty shells and exposes the archive area', async (t) => {
  let clock = 1_700_000_000_000
  const { rootDir, store } = makeStore(t, () => clock)
  store.ensureState()

  const wsA = makeWorkspace('ws-a', 'Project A')
  const wsEmpty = makeWorkspace('ws-empty', 'Empty Registry')
  const wsB = makeWorkspace('ws-b', 'Project B')
  const wsC = makeWorkspace('ws-c', 'Detached Project')
  const wsD = makeWorkspace('ws-d', 'Deleted Project')
  const uuidOne = { id: '4f91f8c4-3faf-4914-956a-b31b27884587', title: '', path: '', sessionIds: [] }
  const uuidTwo = { id: 'b28d7bcb-032e-4ef0-a0d3-7a06330024b3', title: '', path: '', sessionIds: [] }
  const shellId = '11111111-2222-3333-4444-555555555555'
  const registryEntries = [wsA, wsEmpty, wsB, wsD, uuidOne, uuidTwo]
  const registry = { list: () => registryEntries }

  for (const item of [wsA, wsB, wsC, wsD]) store.ensureWorkspace(item)
  // A stored-only detached workspace is listed while it has content or a name.
  store.createMemory(wsC.id, { title: 'C active', content: 'still active' })
  const cArchived = store.createMemory(wsC.id, { title: 'C archived', content: 'archived individually' })
  store.archiveMemory(wsC.id, cArchived.id)
  // wsB is an active workspace that only holds an individually archived memory.
  const bOnly = store.createMemory(wsB.id, { title: 'B archived only', content: 'hidden from browser' })
  store.archiveMemory(wsB.id, bOnly.id)
  store.createMemory(wsA.id, { title: 'A note', content: 'active memory' })
  store.createMemory(wsA.id, { title: 'A second', content: 'another active memory' })
  store.createMemory(wsD.id, { title: 'D note', content: 'to be deleted' })
  // A leftover shell from an old build: no workspace.json, only an index folder.
  fs.mkdirSync(path.join(rootDir, 'workspaces', shellId, 'index'), { recursive: true })
  fs.writeFileSync(path.join(rootDir, 'workspaces', shellId, 'index', 'forgetting.json'), '{"entries":{}}')

  store.archiveWorkspace(wsC.id)
  store.archiveWorkspace(wsEmpty.id)
  store.deleteWorkspace(wsD.id)

  const handler = createMemoryApiHandler({ store, workspaceRegistry: registry, now: () => clock })
  const get = route => callApi(handler, 'GET', route)
  const post = (route, body) => callApi(handler, 'POST', route, { body })

  // 1. Workspace list: real registry workspaces always show (even empty ones);
  //    archived, deleted and unnamed empty shells do not.
  const listed = await get('/workspaces')
  assert.equal(listed.statusCode, 200)
  const ids = listed.body.workspaces.map(item => item.id).sort()
  assert.deepEqual(ids, [wsA.id, wsB.id, uuidOne.id, uuidTwo.id].sort())
  assert.equal(listed.body.workspaces.some(item => item.id === shellId || item.id === wsC.id || item.id === wsD.id), false)

  // 2. Dashboard and single-workspace reads never expose archived, deleted or shell records.
  const dashboard = await get('/dashboard')
  assert.equal(dashboard.statusCode, 200)
  assert.deepEqual(dashboard.body.workspaces.map(item => item.id).sort(), ids)
  for (const hidden of [wsC.id, wsD.id, shellId]) {
    const single = await get(`/dashboard?workspaceId=${hidden}`)
    assert.equal(single.statusCode, 404, `${hidden} must not be listed in the dashboard`)
  }
  // Deleted and shell workspaces do not exist for the browser; an archived
  // workspace answers with a dedicated error that points to restore.
  for (const hidden of [wsD.id, shellId]) {
    const browser = await get(`/memories?workspaceId=${hidden}`)
    assert.equal(browser.statusCode, 404, `${hidden} memories must not be readable`)
  }
  const archivedBrowser = await get(`/memories?workspaceId=${wsC.id}`)
  assert.equal(archivedBrowser.statusCode, 409)
  assert.equal(archivedBrowser.body.error.code, 'WORKSPACE_ARCHIVED')
  const wsBMemories = await get(`/memories?workspaceId=${wsB.id}&state=active`)
  assert.deepEqual(wsBMemories.body.memories, [])

  // 3. Archive area: whole-archived groups include active + archived memories;
  //    active workspaces appear only when they own individually archived memories.
  const archive = await get('/archive')
  assert.equal(archive.statusCode, 200)
  const groupOf = id => archive.body.groups.find(group => group.id === id)
  const groupC = groupOf(wsC.id)
  assert.ok(groupC, 'whole-archived detached workspace must be listed')
  assert.equal(groupC.wholeArchived, true)
  assert.equal(groupC.detached, true)
  assert.equal(groupC.title, 'Detached Project')
  assert.deepEqual(groupC.memories.map(memory => memory.title).sort(), ['C active', 'C archived'])
  assert.equal(groupC.memories.every(memory => memory.state === 'archived'), true)
  assert.ok(groupC.archivedAt, 'the whole-archived group reports when it was archived')
  const groupEmpty = groupOf(wsEmpty.id)
  assert.ok(groupEmpty, 'archived registry workspace without memories must be listed')
  assert.equal(groupEmpty.wholeArchived, true)
  assert.deepEqual(groupEmpty.memories, [])
  const groupB = groupOf(wsB.id)
  assert.ok(groupB, 'active workspace with archived memories must be listed')
  assert.equal(groupB.wholeArchived, false)
  assert.deepEqual(groupB.memories.map(memory => memory.id), [bOnly.id])
  assert.equal(groupOf(wsA.id), undefined)
  assert.equal(groupOf(wsD.id), undefined)
  assert.equal(groupOf(shellId), undefined)

  // 4. Direct writes into an archived workspace are refused.
  const write = await post('/memory', { workspaceId: wsC.id, title: 'Blocked', content: 'no', type: 'project' })
  assert.equal(write.statusCode, 409)
  assert.equal(write.body.error.code, 'WORKSPACE_ARCHIVED')
  assert.equal(store.listMemories(wsC.id).length, 1)
  const restoreMemory = await post('/memory/restore', { workspaceId: wsC.id, id: cArchived.id })
  assert.equal(restoreMemory.statusCode, 409)
  assert.equal(restoreMemory.body.error.code, 'WORKSPACE_ARCHIVED')

  // 5. Permanent deletion inside a whole-archived group is allowed (no restore).
  const activeId = groupC.memories.find(memory => memory.title === 'C active').id
  const singleDelete = await post('/memory/delete', { workspaceId: wsC.id, id: activeId, state: 'any' })
  assert.equal(singleDelete.statusCode, 200)
  const batchDelete = await post('/memories/batch', { workspaceId: wsC.id, ids: [cArchived.id], action: 'delete' })
  assert.equal(batchDelete.statusCode, 200)
  assert.equal(batchDelete.body.ok, true)
  assert.deepEqual(store.listMemories(wsC.id), [])
  assert.deepEqual(store.listArchivedMemories(wsC.id), [])

  // 6. Restoring a workspace does not revive individually archived memories.
  const restored = await post('/workspace/restore', { workspaceId: wsC.id })
  assert.equal(restored.statusCode, 200)
  assert.equal(restored.body.restored, true)
  const listedAfterRestore = await get('/workspaces')
  assert.ok(listedAfterRestore.body.workspaces.some(item => item.id === wsC.id))
  const archiveAfterRestore = await get('/archive')
  assert.equal(archiveAfterRestore.body.groups.some(group => group.id === wsC.id), false)
  const restoredEmpty = await post('/workspace/restore', { workspaceId: wsEmpty.id })
  assert.equal(restoredEmpty.body.restored, true)
  const emptyRecord = (await get('/workspaces')).body.workspaces.find(item => item.id === wsEmpty.id)
  assert.ok(emptyRecord, 'restored empty registry workspace must be listed again')
  assert.equal(emptyRecord.detached, false)
  assert.equal(emptyRecord.activeCount, 0)

  // 7. Deleting a workspace removes only memory storage and hides it from every view.
  const deleted = await post('/workspace/delete', { workspaceId: wsB.id })
  assert.equal(deleted.statusCode, 200)
  assert.equal(deleted.body.ok, true)
  assert.equal(deleted.body.removed, 1)
  assert.equal(fs.existsSync(store.workspaceDir(wsB.id)), false)
  assert.ok(registryEntries.some(item => item.id === wsB.id), 'DSH registry entries must be untouched')
  assert.equal((await get('/workspaces')).body.workspaces.some(item => item.id === wsB.id), false)
  assert.equal((await get('/archive')).body.groups.some(group => group.id === wsB.id), false)
  assert.equal((await get(`/memories?workspaceId=${wsB.id}`)).statusCode, 404)

  // 8. A new memory produced later clears the tombstone and lets the workspace return.
  //    Writing is what brings a deleted workspace back; reading it before that does not.
  clock += 1000
  const revived = await post('/memory', { workspaceId: wsB.id, title: 'Back again', content: 'fresh memory', type: 'project' })
  assert.equal(revived.statusCode, 200)
  assert.ok((await get('/workspaces')).body.workspaces.some(item => item.id === wsB.id))
  const backMemories = await get(`/memories?workspaceId=${wsB.id}`)
  assert.deepEqual(backMemories.body.memories.map(memory => memory.title), ['Back again'])
  assert.equal((await get('/archive')).body.groups.some(group => group.id === wsB.id), false)
})

test('memory UI exposes workspace archive/delete, the archive area and active-only browsing', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  // Main browser: no state filter and always active memories.
  assert.doesNotMatch(clientSource, /stateFilter/)
  assert.match(clientSource, /new URLSearchParams\(\{ workspaceId, state: 'active' \}\)/)
  // Top-level view switch and archive rendering.
  assert.match(clientSource, /setView\(previous => previous === 'dashboard' \? 'settings' : 'dashboard'\)/)
  assert.match(clientSource, /setView\(previous => previous === 'archive' \? 'settings' : 'archive'\)/)
  assert.match(clientSource, /function renderArchive\(\)/)
  assert.match(clientSource, /requestJson\('\/archive'\)/)
  // Workspace actions next to the settings workspace picker.
  assert.match(clientSource, /async function archiveSelectedWorkspace\(\)[\s\S]*?requestJson\('\/workspace\/archive'/)
  assert.match(clientSource, /async function deleteSelectedWorkspace\(\)[\s\S]*?window\.confirm\(tf\('workspaceDeleteConfirm'[\s\S]*?requestJson\('\/workspace\/delete'/)
  assert.match(clientSource, /async function restoreArchivedWorkspace\(group\)[\s\S]*?requestJson\('\/workspace\/restore'/)
  assert.match(clientSource, /async function deleteArchivedWorkspace\(group\)[\s\S]*?window\.confirm\(tf\('workspaceDeleteConfirm'/)
  assert.match(clientSource, /async function restoreArchivedMemory\(group, memory\)[\s\S]*?requestJson\('\/memory\/restore'/)
  assert.match(clientSource, /async function deleteArchivedMemory\(group, memory\)[\s\S]*?window\.confirm\(t\('confirmDelete'\)\)/)
  // A whole-archived group has no per-memory restore affordance.
  const archiveFn = clientSource.slice(
    clientSource.indexOf('function renderArchive()'),
    clientSource.indexOf('function renderTransfer()'),
  )
  assert.ok(archiveFn.length > 0)
  assert.match(archiveFn, /const whole = group\.wholeArchived === true/)
  assert.match(archiveFn, /!whole && h\('button'/)
  assert.match(archiveFn, /whole && h\('div', \{ style: s\.hint \}, t\('archiveRestoreWorkspaceNote'\)\)/)
  // Bilingual copy for every new key.
  const enStart = clientSource.indexOf('en: {')
  const zhStart = clientSource.indexOf('zh: {')
  assert.ok(enStart >= 0 && zhStart > enStart)
  const enBlock = clientSource.slice(enStart, zhStart)
  const zhBlock = clientSource.slice(zhStart)
  for (const key of [
    'archiveOpen', 'archiveBack', 'unnamedWorkspace', 'workspaceActionArchive', 'workspaceActionDelete',
    'workspaceArchivedNotice', 'workspaceDeletedNotice', 'workspaceDeleteConfirm', 'archiveHeading', 'archiveNote',
    'archiveLoading', 'archiveLoadFailed', 'archiveEmpty', 'archiveCount', 'archiveWorkspaceArchivedBadge',
    'archiveRestoreWorkspace', 'archiveDeleteWorkspace', 'archiveRestoreWorkspaceNote', 'archiveEmptyWorkspace',
    'archiveDeleteMemory', 'archiveWorkspaceRestored',
  ]) {
    assert.match(enBlock, new RegExp(`\\b${key}:`), `missing en copy for ${key}`)
    assert.match(zhBlock, new RegExp(`\\b${key}:`), `missing zh copy for ${key}`)
  }
})

test('archive batch actions restore individually archived memories and delete whole-archived ones', async (t) => {
  let clock = 1_700_000_000_000
  const { store } = makeStore(t, () => clock)
  store.ensureState()
  const wsActive = makeWorkspace('ws-active', 'Active Project')
  const wsWhole = makeWorkspace('ws-whole', 'Whole Archived')
  store.ensureWorkspace(wsActive)
  store.ensureWorkspace(wsWhole)

  const a1 = store.createMemory(wsActive.id, { title: 'A one', content: 'first archived' })
  const a2 = store.createMemory(wsActive.id, { title: 'A two', content: 'second archived' })
  const a3 = store.createMemory(wsActive.id, { title: 'A three', content: 'third archived' })
  store.archiveMemory(wsActive.id, a1.id)
  store.archiveMemory(wsActive.id, a2.id)
  store.archiveMemory(wsActive.id, a3.id)
  const w1 = store.createMemory(wsWhole.id, { title: 'W one', content: 'whole 1' })
  const w2 = store.createMemory(wsWhole.id, { title: 'W two', content: 'whole 2' })
  store.archiveWorkspace(wsWhole.id)

  const handler = createMemoryApiHandler({
    store,
    workspaceRegistry: { list: () => [wsActive, wsWhole] },
    now: () => clock,
  })
  const get = route => callApi(handler, 'GET', route)
  const post = (route, body) => callApi(handler, 'POST', route, { body })

  // Individually archived group: batch restore reports each id independently.
  const restored = await post('/memories/batch', {
    workspaceId: wsActive.id,
    action: 'restore',
    ids: [a1.id, a2.id, 'm-missing'],
  })
  assert.equal(restored.statusCode, 200)
  assert.deepEqual([...restored.body.succeeded].sort(), [a1.id, a2.id].sort())
  assert.equal(restored.body.failed.length, 1)
  assert.equal(restored.body.failed[0].id, 'm-missing')
  assert.deepEqual(store.listMemories(wsActive.id).map(memory => memory.id).sort(), [a1.id, a2.id].sort())
  assert.deepEqual(store.listArchivedMemories(wsActive.id).map(memory => memory.id), [a3.id])

  // Whole-archived workspace: restoring individual memories stays refused;
  // permanent batch deletion is allowed (same as the single-memory button).
  const refused = await post('/memories/batch', { workspaceId: wsWhole.id, action: 'restore', ids: [w1.id] })
  assert.equal(refused.statusCode, 409)
  assert.equal(refused.body.error.code, 'WORKSPACE_ARCHIVED')
  assert.deepEqual(store.listMemories(wsWhole.id).map(memory => memory.id).sort(), [w1.id, w2.id].sort())

  const deleted = await post('/memories/batch', { workspaceId: wsWhole.id, action: 'delete', ids: [w1.id, w2.id] })
  assert.equal(deleted.statusCode, 200)
  assert.deepEqual([...deleted.body.succeeded].sort(), [w1.id, w2.id].sort())
  assert.deepEqual(store.listMemories(wsWhole.id), [])
  assert.deepEqual(store.listArchivedMemories(wsWhole.id), [])

  // /archive reflects both operations; the empty whole-archived workspace
  // remains listed so its "Restore workspace" button is still reachable.
  const archive = await get('/archive')
  const groupActive = archive.body.groups.find(group => group.id === wsActive.id)
  assert.deepEqual(groupActive.memories.map(memory => memory.id), [a3.id])
  const groupWhole = archive.body.groups.find(group => group.id === wsWhole.id)
  assert.ok(groupWhole)
  assert.deepEqual(groupWhole.memories, [])
})

test('archive selection pruning keeps only memories still listed in the same group', () => {
  const { pruneArchiveSelection } = loadClient().__test
  const groups = [
    { id: 'g1', memories: [{ id: 'm1' }, { id: 'm2' }] },
    { id: 'g2', memories: [{ id: 'm3' }] },
  ]
  const selection = { g1: ['m1', 'gone'], g2: ['m3'], ghost: ['m9'] }
  const pruned = pruneArchiveSelection(selection, groups)
  assert.deepEqual(pruned, { g1: ['m1'], g2: ['m3'] })
  // Unchanged selections keep their reference so React can skip a rerender.
  assert.equal(pruneArchiveSelection(pruned, groups), pruned)
  assert.deepEqual(pruneArchiveSelection(undefined, groups), {})
  assert.deepEqual(pruneArchiveSelection({ g1: ['m1'] }, []), {})
})

test('memory UI offers archive batch actions and a fixed-size scrolling list window', () => {
  const clientSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  // Archive batch behavior: one shared endpoint, confirmation for permanent
  // deletion, and restore hidden for whole-archived groups.
  assert.match(clientSource, /const \[archiveSelected, setArchiveSelected\] = useState\(\(\) => \(\{\}\)\)/)
  assert.match(clientSource, /async function runArchiveBatch\(group, action\)[\s\S]*?if \(action === 'restore' && whole\) return[\s\S]*?requestJson\('\/memories\/batch'[\s\S]*?ids \}/)
  assert.match(clientSource, /window\.confirm\(tf\('archiveBatchDeleteConfirm', \{ name, count: ids\.length \}\)\)/)
  assert.match(clientSource, /setArchiveNotice\(tf\(action === 'restore' \? 'archiveBatchRestored' : 'archiveBatchDeleted'/)
  assert.match(clientSource, /toggleArchiveGroupSelected\(groupId, memories\.map\(memory => memory\.id\)\)/)
  assert.match(clientSource, /toggleArchiveSelected\(groupId, memory\.id\)/)
  const archiveFn = clientSource.slice(
    clientSource.indexOf('function renderArchive()'),
    clientSource.indexOf('function renderTransfer()'),
  )
  assert.ok(archiveFn.length > 0)
  assert.match(archiveFn, /archiveBatchBar/)
  assert.match(archiveFn, /whole && h\('div', \{ style: s\.hint \}, t\('archiveRestoreWorkspaceNote'\)\)/)
  assert.equal((archiveFn.match(/batch-restore:/g) || []).length, 1, 'batch restore is only rendered for non-whole groups')
  assert.match(archiveFn, /batch-delete:/)
  // The active memory list sits inside a fixed-height, internally scrolling window.
  assert.match(clientSource, /memoryListWindow: \{[\s\S]*?height: 480, maxHeight: 480[\s\S]*?overflowY: 'auto', overflowX: 'hidden'/)
  const browserFn = clientSource.slice(
    clientSource.indexOf('function renderMemoryBrowser()'),
    clientSource.indexOf('function renderArchive()'),
  )
  assert.ok(browserFn.length > 0)
  assert.match(browserFn, /style: s\.memoryListWindow,\s*role: 'list',[\s\S]*?listMemories\.map\(memory => \{/)
  // Bilingual copy for every new key.
  const enStart = clientSource.indexOf('en: {')
  const zhStart = clientSource.indexOf('zh: {')
  assert.ok(enStart >= 0 && zhStart > enStart)
  const enBlock = clientSource.slice(enStart, zhStart)
  const zhBlock = clientSource.slice(zhStart)
  for (const key of [
    'archiveSelectAll', 'archiveBatchRestore', 'archiveBatchDelete', 'archiveBatchDeleteConfirm',
    'archiveBatchRestored', 'archiveBatchDeleted', 'archiveWholeBatchHint',
  ]) {
    assert.match(enBlock, new RegExp(`\\b${key}:`), `missing en copy for ${key}`)
    assert.match(zhBlock, new RegExp(`\\b${key}:`), `missing zh copy for ${key}`)
  }
})
