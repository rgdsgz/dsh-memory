import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

import {
  hybridSearch,
  embeddingConfigStatus,
  resolveEmbeddingConfig,
  semanticConfigStatus,
} from './embeddings.js'
import {
  FORGETTING_RESIDUAL,
  FORGETTING_STEEPNESS,
  normalizeMemoryCycleDays,
  normalizeReviewBackFraction,
  normalizeVerificationCycleSeconds,
  resolveMemoryCycleMs,
} from './forgetting.js'
import { workspaceDirectory } from './context.js'
import { errorWithCode, MEMORY_STATES, MEMORY_TYPES, normalizeMemoryId } from './store.js'
import {
  defaultExportPath,
  exportMemoriesToFile,
  importBundle,
  MAX_IMPORT_BYTES,
} from './transfer.js'

export const API_PREFIX = '/api/rgdsgz/dsh-memory'
export const MAX_REQUEST_BYTES = MAX_IMPORT_BYTES + 16 * 1024 * 1024

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sendJson(res, status, payload) {
  if (res.headersSent || res.writableEnded) return
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_REQUEST_BYTES) {
      throw errorWithCode(`request body is larger than ${MAX_REQUEST_BYTES} bytes`, 'BODY_TOO_LARGE')
    }
    chunks.push(buffer)
  }
  if (size === 0) return {}
  const type = String(req.headers?.['content-type'] ?? '').toLowerCase()
  if (!type.includes('application/json')) {
    throw errorWithCode('request content-type must be application/json', 'UNSUPPORTED_MEDIA_TYPE')
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw errorWithCode('request body is not valid JSON', 'BAD_JSON')
  }
}

function statusForError(error) {
  switch (error?.code) {
    case 'NOT_FOUND':
      return 404
    case 'DUPLICATE_TITLE':
    case 'IMPORT_CONFLICT':
    case 'WORKSPACE_ARCHIVED':
      return 409
    case 'BODY_TOO_LARGE':
    case 'IMPORT_TOO_LARGE':
      return 413
    case 'UNSUPPORTED_MEDIA_TYPE':
      return 415
    case 'BAD_JSON':
    case 'IMPORT_INVALID':
    case 'IMPORT_UNSUPPORTED_VERSION':
    case 'EXPORT_EMPTY':
    case 'EMBEDDING_CONFIG_INVALID':
    case 'SUPPLEMENT_BAD_INPUT':
      return 400
    case 'SUPPLEMENT_WORKSPACE_NOT_ELIGIBLE':
    case 'SUPPLEMENT_NO_SESSIONS':
    case 'SUPPLEMENT_MODEL_UNAVAILABLE':
    case 'SUPPLEMENT_IN_PROGRESS':
      return 409
    case 'SUPPLEMENT_UNAVAILABLE':
      return 503
    case 'IMPORT_PARTIAL':
      return 500
    default:
      return error instanceof TypeError ? 400 : 500
  }
}

function registryList(workspaceRegistry) {
  if (!workspaceRegistry || typeof workspaceRegistry.list !== 'function') return []
  try {
    const list = workspaceRegistry.list()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function readStoredWorkspaces(store) {
  const root = path.join(store.rootDir, 'workspaces')
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  const result = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const id = entry.name
    let meta = null
    try {
      const parsed = JSON.parse(readFileSync(path.join(root, id, 'workspace.json'), 'utf8'))
      if (isRecord(parsed)) meta = parsed
    } catch {}
    if (!meta) {
      const hasData = ['memory', 'archive', 'index'].some(name => existsSync(path.join(root, id, name)))
      if (!hasData) continue
      meta = { workspaceId: id }
    }
    result.push({
      id,
      title: typeof meta.title === 'string' ? meta.title : null,
      path: typeof meta.path === 'string' ? meta.path : null,
      createdAt: typeof meta.createdAt === 'string' ? meta.createdAt : '',
      updatedAt: typeof meta.updatedAt === 'string' ? meta.updatedAt : '',
      detached: true,
    })
  }
  return result
}

function listWorkspaceRecords(store, workspaceRegistry) {
  const map = new Map()
  for (const stored of readStoredWorkspaces(store)) map.set(stored.id, stored)
  for (const workspace of registryList(workspaceRegistry)) {
    if (!workspace || typeof workspace.id !== 'string') continue
    const stored = map.get(workspace.id)
    const directory = workspaceDirectory(workspaceRegistry, workspace)
    map.set(workspace.id, {
      id: workspace.id,
      title: typeof workspace.title === 'string' && workspace.title
        ? workspace.title
        : (stored?.title ?? null),
      path: directory || (stored?.path ?? null),
      createdAt: stored?.createdAt ?? (typeof workspace.createdAt === 'string' ? workspace.createdAt : ''),
      updatedAt: stored?.updatedAt ?? '',
      detached: false,
    })
  }
  return [...map.values()]
}

function summarizeMemory(memory) {
  return {
    id: memory.id,
    title: memory.title,
    description: memory.description,
    type: memory.type,
    tags: memory.tags ?? [],
    createdAt: memory.createdAt,
    updatedAt: memory.updatedAt,
    pinned: memory.pinned === true,
    state: memory.state ?? 'active',
    archivedAt: memory.archivedAt ?? '',
  }
}

function publicMemory(memory) {
  return {
    ...summarizeMemory(memory),
    content: memory.content,
    originSessionId: memory.originSessionId ?? '',
  }
}

function resolveWorkspaceRecord(store, workspaceRegistry, rawId) {
  if (typeof rawId !== 'string' || !rawId.trim()) throw new TypeError('workspaceId must be a non-empty string')
  const id = rawId.trim()
  // Validates the id and rejects traversal before any lookup.
  const dir = store.workspaceDir(id)
  const record = listWorkspaceRecords(store, workspaceRegistry).find(item => item.id === id)
  if (record) return { id, title: record.title, path: record.path }
  if (existsSync(dir)) return { id, title: null, path: null }
  throw errorWithCode(`workspace "${id}" was not found`, 'NOT_FOUND')
}

function workspaceFlagsOf(store, workspaceId) {
  if (typeof store.workspaceFlags === 'function') return store.workspaceFlags(workspaceId)
  return { archivedAt: '', deletedAt: '' }
}

/**
 * Workspace-scoped read endpoints only serve live workspaces. A tombstoned
 * workspace does not exist for the API; a whole-archived workspace is read
 * through /archive only and must be restored before its memories are browsed.
 */
function assertWorkspaceAccessible(store, workspaceRegistry, workspaceId) {
  const record = listWorkspaceRecords(store, workspaceRegistry).find(item => item.id === workspaceId)
  if (record && isUnnamedEmptyShell(record, store.stats(workspaceId))) {
    throw errorWithCode(`workspace "${workspaceId}" was not found`, 'NOT_FOUND')
  }
  const flags = workspaceFlagsOf(store, workspaceId)
  if (flags.deletedAt) {
    throw errorWithCode(`workspace "${workspaceId}" was not found`, 'NOT_FOUND')
  }
  if (flags.archivedAt) {
    throw errorWithCode(
      `workspace "${workspaceId}" is archived; restore the workspace before browsing its memories`,
      'WORKSPACE_ARCHIVED',
    )
  }
}

/**
 * A stored folder with no name and no memories at all is a leftover shell
 * (old versioned builds used to create one from context resolution). Keep the
 * files, but never list the shell or offer it for selection.
 */
function isUnnamedEmptyShell(record, stats) {
  return record.detached === true
    && !record.title
    && !record.path
    && stats.activeCount === 0
    && stats.archivedCount === 0
}

function configView(getConfig) {
  const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
  const embedding = resolveEmbeddingConfig(config)
  const embeddingStatus = embeddingConfigStatus(embedding)
  const semantic = semanticConfigStatus(config)
  return {
    retention: {
      memoryCycleDays: normalizeMemoryCycleDays(config.memoryCycleDays),
      reviewBackFraction: normalizeReviewBackFraction(config.reviewBackFraction),
      verificationCycleSeconds: normalizeVerificationCycleSeconds(config.verificationCycleSeconds),
      effectiveCycleMs: resolveMemoryCycleMs(config),
    },
    embedding: {
      provider: embedding.provider,
      model: embedding.model,
      configured: embeddingStatus.enabled,
      status: embeddingStatus.enabled ? 'ready' : 'disabled',
      reason: embeddingStatus.reason,
    },
    semantic: {
      enabled: semantic.enabled,
      mode: semantic.mode,
      provider: semantic.provider,
      model: semantic.model,
      configured: semantic.configured,
      status: semantic.status,
      reason: semantic.reason,
      searchAvailable: semantic.searchAvailable,
    },
  }
}

/**
 * Create the JSON handler used by DSH's authenticated web server route.
 * The route itself is registered with default (required) authentication.
 */
export function createMemoryApiHandler({
  store,
  workspaceRegistry,
  getConfig = () => ({}),
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  supplement = null,
}) {
  return async function handle(req, res) {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!url.pathname.startsWith(API_PREFIX)) {
        sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'unknown dsh-memory endpoint' } })
        return
      }
      let route = url.pathname.slice(API_PREFIX.length).replace(/\/+$/, '')
      if (!route) route = '/'
      const method = String(req.method ?? 'GET').toUpperCase()
      const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
      const cycleDays = normalizeMemoryCycleDays(config.memoryCycleDays)
      const cycleMs = resolveMemoryCycleMs(config)
      const settle = workspaceId => {
        if (typeof store.settleExpiredMemories === 'function') {
          store.settleExpiredMemories(workspaceId, { cycleDays, cycleMs })
        }
      }

      if (route === '/supplement/workspaces' && method === 'GET') {
        if (!supplement) throw errorWithCode('memory supplement is unavailable', 'SUPPLEMENT_UNAVAILABLE')
        sendJson(res, 200, { ok: true, workspaces: supplement.listWorkspaces() })
        return
      }

      if (route === '/supplement/models' && method === 'GET') {
        if (!supplement) throw errorWithCode('memory supplement is unavailable', 'SUPPLEMENT_UNAVAILABLE')
        sendJson(res, 200, { ok: true, providers: await supplement.listModels() })
        return
      }

      if (route === '/supplement/status' && method === 'GET') {
        if (!supplement) throw errorWithCode('memory supplement is unavailable', 'SUPPLEMENT_UNAVAILABLE')
        const job = supplement.getStatus({
          jobId: (url.searchParams.get('jobId') ?? '').trim(),
          workspaceId: (url.searchParams.get('workspaceId') ?? '').trim(),
        })
        sendJson(res, 200, { ok: true, job: job ?? null })
        return
      }

      if (route === '/workspaces' && method === 'GET') {
        const records = []
        for (const record of listWorkspaceRecords(store, workspaceRegistry)) {
          const flags = workspaceFlagsOf(store, record.id)
          if (flags.deletedAt || flags.archivedAt) continue
          if (isUnnamedEmptyShell(record, store.stats(record.id))) continue
          settle(record.id)
          const stats = store.stats(record.id)
          records.push({
            ...record,
            ...stats,
            defaultExportPath: defaultExportPath(store, { id: record.id, title: record.title, path: record.path }, now()),
          })
        }
        records
          .sort((a, b) => String(a.title || a.path || a.id).localeCompare(String(b.title || b.path || b.id), 'zh-Hans-CN'))
        sendJson(res, 200, { ok: true, workspaces: records, ...configView(getConfig) })
        return
      }

      if (route === '/dashboard' && method === 'GET') {
        const requestedWorkspaceId = (url.searchParams.get('workspaceId') ?? '').trim()
        let records = listWorkspaceRecords(store, workspaceRegistry)
        if (requestedWorkspaceId) {
          const selected = resolveWorkspaceRecord(store, workspaceRegistry, requestedWorkspaceId)
          const known = records.find(record => record.id === selected.id)
          records = [known ?? { ...selected, detached: true }]
        }
        const workspaceViews = records
          .filter(record => {
            const flags = workspaceFlagsOf(store, record.id)
            if (flags.deletedAt || flags.archivedAt) return false
            return !isUnnamedEmptyShell(record, store.stats(record.id))
          })
          .map(record => {
            settle(record.id)
            const stats = store.stats(record.id)
            const statusMap = new Map(
              (typeof store.forgettingStatus === 'function'
                ? store.forgettingStatus(record.id, { cycleDays, cycleMs })
                : []).map(item => [item.id, item]),
            )
            const memories = store.listMemories(record.id).map(memory => {
              const status = statusMap.get(memory.id) ?? {
                pinned: memory.pinned === true,
                position: 0,
                weight: 1,
                remainingMs: memory.pinned === true ? null : null,
                anchoredAt: null,
              }
              return {
                id: memory.id,
                title: memory.title,
                type: memory.type,
                pinned: memory.pinned === true,
                weight: Number(status.weight.toFixed(4)),
                position: Number(status.position.toFixed(4)),
                remainingMs: status.remainingMs,
                anchoredAt: status.anchoredAt ?? '',
                originSessionId: memory.originSessionId ?? '',
                createdAt: memory.createdAt,
                updatedAt: memory.updatedAt,
              }
            }).sort((a, b) => a.weight - b.weight || a.title.localeCompare(b.title, 'zh-Hans-CN'))
            const decaying = memories.filter(memory => !memory.pinned)
            const averageWeight = decaying.length > 0
              ? Number((decaying.reduce((sum, memory) => sum + memory.weight, 0) / decaying.length).toFixed(4))
              : null
            return {
              id: record.id,
              title: record.title,
              path: record.path,
              detached: record.detached === true,
              stats,
              averageWeight,
              memories,
            }
          })
          .sort((a, b) => String(a.title || a.path || a.id).localeCompare(String(b.title || b.path || b.id), 'zh-Hans-CN'))
        if (requestedWorkspaceId && workspaceViews.length === 0) {
          throw errorWithCode(`workspace "${requestedWorkspaceId}" was not found`, 'NOT_FOUND')
        }
        sendJson(res, 200, {
          ok: true,
          generatedAt: new Date(now()).toISOString(),
          curve: { exponent: 1, steepness: FORGETTING_STEEPNESS, residual: FORGETTING_RESIDUAL },
          ...configView(getConfig),
          workspaces: workspaceViews,
        })
        return
      }

      if (route === '/archive' && method === 'GET') {
        const groups = []
        for (const record of listWorkspaceRecords(store, workspaceRegistry)) {
          const flags = workspaceFlagsOf(store, record.id)
          if (flags.deletedAt) continue
          const wholeArchived = flags.archivedAt !== ''
          let archived
          if (wholeArchived) {
            // A whole-archived workspace is shown even when it holds no
            // memories, otherwise the settings UI could never restore it.
            archived = [...store.listMemories(record.id), ...store.listArchivedMemories(record.id)]
          } else {
            if (store.listMemories(record.id).length > 0) settle(record.id)
            archived = store.listArchivedMemories(record.id)
            if (archived.length === 0) continue
          }
          const stats = store.stats(record.id)
          const memories = archived
            .map(memory => ({ ...summarizeMemory(memory), state: 'archived' }))
            .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || String(a.id).localeCompare(String(b.id)))
          groups.push({
            id: record.id,
            title: record.title,
            path: record.path,
            detached: record.detached === true,
            wholeArchived,
            archivedAt: flags.archivedAt,
            stats,
            totalArchived: memories.length,
            memories,
          })
        }
        groups.sort((a, b) => String(a.title || a.path || '').localeCompare(String(b.title || b.path || ''), 'zh-Hans-CN')
          || String(a.id).localeCompare(String(b.id)))
        sendJson(res, 200, { ok: true, groups })
        return
      }

      if (route === '/memories' && method === 'GET') {
        const workspace = resolveWorkspaceRecord(store, workspaceRegistry, url.searchParams.get('workspaceId'))
        assertWorkspaceAccessible(store, workspaceRegistry, workspace.id)
        settle(workspace.id)
        const stateParam = url.searchParams.get('state') || 'all'
        if (![...MEMORY_STATES, 'all'].includes(stateParam)) {
          throw new TypeError(`state must be one of: ${[...MEMORY_STATES, 'all'].join(', ')}`)
        }
        const states = stateParam === 'all' ? [...MEMORY_STATES] : [stateParam]
        const type = url.searchParams.get('type') || undefined
        if (type && !MEMORY_TYPES.includes(type)) throw new TypeError(`type must be one of: ${MEMORY_TYPES.join(', ')}`)
        const query = (url.searchParams.get('query') ?? '').trim()
        if (query) {
          let searchConfig = config
          // The settings-page search runs without a session, so only the
          // custom embeddings API can serve semantic search here. The
          // session-model mode is used by memory_search inside a session.
          const semantic = semanticConfigStatus(config)
          if (url.searchParams.get('semantic') === '0' || !semantic.searchAvailable) {
            searchConfig = { ...config, semanticSearchEnabled: false }
          }
          const limitRaw = Number(url.searchParams.get('limit'))
          const limit = Number.isFinite(limitRaw) ? Math.min(25, Math.max(1, Math.trunc(limitRaw))) : 8
          const result = await hybridSearch(store, workspace.id, query, {
            limit,
            type,
            states,
            config: searchConfig,
            fetchImpl,
            // The settings page search is for managing memories; it keeps
            // pure relevance ranking and does not apply the recall weight.
            recallWeighting: 0,
          })
          sendJson(res, 200, {
            ok: true,
            workspaceId: workspace.id,
            mode: 'search',
            total: result.total,
            memories: result.matches,
            semantic: result.semantic,
          })
          return
        }
        const source = stateParam === 'all'
          ? store.listAllMemories(workspace.id)
          : stateParam === 'archived'
            ? store.listArchivedMemories(workspace.id)
            : store.listMemories(workspace.id)
        const filtered = source.filter(memory => !type || memory.type === type)
        const stats = store.stats(workspace.id)
        sendJson(res, 200, {
          ok: true,
          workspaceId: workspace.id,
          mode: 'list',
          total: filtered.length,
          memories: filtered.map(summarizeMemory),
          stats,
        })
        return
      }

      if (route === '/memory' && method === 'GET') {
        const workspace = resolveWorkspaceRecord(store, workspaceRegistry, url.searchParams.get('workspaceId'))
        assertWorkspaceAccessible(store, workspaceRegistry, workspace.id)
        settle(workspace.id)
        const id = url.searchParams.get('id') ?? ''
        const state = url.searchParams.get('state')
        let memory
        if (state) {
          if (!MEMORY_STATES.includes(state)) throw new TypeError('state must be active or archived')
          memory = store.readMemory(workspace.id, id, { state })
        } else {
          memory = store.readMemoryAny(workspace.id, id)
        }
        if (!memory) throw errorWithCode(`memory "${id}" was not found in this workspace`, 'NOT_FOUND')
        sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
        return
      }

      if (method === 'POST') {
        const body = await readJsonBody(req)
        if (!isRecord(body)) throw new TypeError('request body must be a JSON object')

        if (route === '/supplement/start') {
          if (!supplement) throw errorWithCode('memory supplement is unavailable', 'SUPPLEMENT_UNAVAILABLE')
          const job = await supplement.start(body)
          sendJson(res, 202, { ok: true, job })
          return
        }

        if (route === '/supplement/cancel') {
          if (!supplement) throw errorWithCode('memory supplement is unavailable', 'SUPPLEMENT_UNAVAILABLE')
          const job = supplement.cancel({ workspaceId: body.workspaceId, jobId: body.jobId })
          sendJson(res, 200, { ok: true, job: job ?? null })
          return
        }

        if (route === '/workspace/archive' || route === '/workspace/restore' || route === '/workspace/delete') {
          const workspace = resolveWorkspaceRecord(store, workspaceRegistry, body.workspaceId)
          if (route === '/workspace/archive') {
            if (typeof store.isWorkspaceDeleted === 'function' && store.isWorkspaceDeleted(workspace.id)) {
              throw errorWithCode(`workspace "${workspace.id}" was not found`, 'NOT_FOUND')
            }
            const result = store.archiveWorkspace(workspace.id)
            sendJson(res, 200, {
              ok: true,
              workspaceId: workspace.id,
              archivedAt: result.archivedAt,
              alreadyArchived: result.changed === false,
            })
            return
          }
          if (route === '/workspace/restore') {
            if (typeof store.isWorkspaceDeleted === 'function' && store.isWorkspaceDeleted(workspace.id)) {
              throw errorWithCode(`workspace "${workspace.id}" was not found`, 'NOT_FOUND')
            }
            const result = store.restoreWorkspace(workspace.id)
            sendJson(res, 200, { ok: true, workspaceId: workspace.id, restored: result.restored !== false })
            return
          }
          const result = store.deleteWorkspace(workspace.id)
          sendJson(res, 200, {
            ok: true,
            workspaceId: workspace.id,
            deleted: true,
            deletedAt: result.deletedAt,
            removed: result.removed,
            stats: result.stats,
          })
          return
        }

        const workspace = resolveWorkspaceRecord(store, workspaceRegistry, body.workspaceId)
        // A tombstoned workspace is gone for every workspace-scoped endpoint
        // until new memory is written for it again. Creating a memory (or
        // importing one) is exactly what clears the tombstone.
        const canRevive = route === '/memory' || route === '/import'
        if (!canRevive && typeof store.isWorkspaceDeleted === 'function' && store.isWorkspaceDeleted(workspace.id)) {
          throw errorWithCode(`workspace "${workspace.id}" was not found`, 'NOT_FOUND')
        }
        const workspaceArchived = typeof store.isWorkspaceArchived === 'function' && store.isWorkspaceArchived(workspace.id)
        if (workspaceArchived) {
          // Archived workspaces are read-only for memories. The archive area
          // may still permanently delete single memories and export them.
          const allowed = route === '/memory/delete'
            || (route === '/memories/batch' && body.action === 'delete')
            || route === '/export'
          if (!allowed) {
            throw errorWithCode(
              'workspace is archived; restore the workspace before changing its memories',
              'WORKSPACE_ARCHIVED',
            )
          }
        } else {
          settle(workspace.id)
        }

        if (route === '/memory') {
          const memory = store.createMemory(workspace.id, {
            title: body.title,
            description: body.description,
            type: body.type,
            tags: body.tags,
            content: body.content,
            pinned: body.pinned === true,
          }, {
            pinned: body.pinned === true,
          })
          sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
          return
        }
        if (route === '/memory/update') {
          if (!isRecord(body.patch)) throw new TypeError('patch must be an object')
          const patch = {}
          for (const key of ['title', 'description', 'type', 'tags', 'content', 'pinned']) {
            if (body.patch[key] !== undefined) patch[key] = body.patch[key]
          }
          if (patch.pinned !== undefined && typeof patch.pinned !== 'boolean') throw new TypeError('pinned must be a boolean')
          const memory = store.updateMemory(workspace.id, body.id, patch, {
          })
          sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
          return
        }
        if (route === '/memory/delete') {
          const state = body.state ?? 'any'
          if (![...MEMORY_STATES, 'any'].includes(state)) throw new TypeError('state must be active, archived, or any')
          const deleted = store.deleteMemory(workspace.id, body.id, { state })
          if (!deleted) throw errorWithCode(`memory "${body.id}" was not found in this workspace`, 'NOT_FOUND')
          sendJson(res, 200, { ok: true, deleted: true })
          return
        }
        if (route === '/memory/archive') {
          const memory = store.archiveMemory(workspace.id, body.id)
          sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
          return
        }
        if (route === '/memory/restore') {
          const memory = store.restoreMemory(workspace.id, body.id, {
          })
          sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
          return
        }
        if (route === '/memory/pin') {
          if (typeof body.pinned !== 'boolean') throw new TypeError('pinned must be a boolean')
          const memory = store.setPinned(workspace.id, body.id, body.pinned)
          sendJson(res, 200, { ok: true, memory: publicMemory(memory) })
          return
        }
        if (route === '/memories/batch') {
          const action = body.action
          if (!['delete', 'archive', 'restore', 'pin', 'unpin'].includes(action)) {
            throw new TypeError('action must be one of: delete, archive, restore, pin, unpin')
          }
          if (!Array.isArray(body.ids) || body.ids.length === 0) {
            throw new TypeError('ids must be a non-empty array of memory ids')
          }
          if (body.ids.length > 5000) throw new TypeError('ids must contain at most 5000 memory ids')
          if (!body.ids.every(id => typeof id === 'string' && id.trim())) {
            throw new TypeError('ids must be an array of non-empty memory id strings')
          }
          // Each id is handled independently: one missing or invalid memory
          // never prevents the remaining selected memories from being updated.
          const succeeded = []
          const failed = []
          const updated = []
          const seen = new Set()
          let changed = false
          for (const rawId of body.ids) {
            let id = null
            try {
              id = normalizeMemoryId(rawId)
              if (seen.has(id)) continue
              seen.add(id)
              if (action === 'delete') {
                const deleted = store.deleteMemory(workspace.id, id, { state: 'any', rebuild: false })
                if (!deleted) {
                  throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
                }
                changed = true
                succeeded.push(id)
                continue
              }
              const memory = action === 'archive'
                ? store.archiveMemory(workspace.id, id, { rebuild: false })
                : action === 'restore'
                  ? store.restoreMemory(workspace.id, id, { rebuild: false })
                  : store.setPinned(workspace.id, id, action === 'pin', { rebuild: false })
              changed = true
              succeeded.push(memory.id)
            } catch (error) {
              failed.push({
                id: id ?? rawId,
                code: error?.code ?? (error instanceof TypeError ? 'INVALID_ARGUMENT' : 'INTERNAL_ERROR'),
                message: String(error?.message ?? 'memory operation failed'),
              })
            }
          }
          if (changed) store.rebuildIndex(workspace.id)
          if (action !== 'delete') {
            for (const id of succeeded) {
              const memory = store.readMemoryAny(workspace.id, id)
              if (!memory) continue
              updated.push({
                id: memory.id,
                state: memory.state,
                pinned: memory.pinned === true,
                updatedAt: memory.updatedAt,
                archivedAt: memory.archivedAt ?? '',
              })
            }
          }
          sendJson(res, 200, {
            ok: true,
            action,
            total: succeeded.length + failed.length,
            succeeded,
            failed,
            updated,
          })
          return
        }
        if (route === '/export') {
          if (!Array.isArray(body.ids)) throw new TypeError('ids must be an array of memory ids')
          const result = exportMemoriesToFile(store, workspace, {
            ids: body.ids,
            targetPath: body.path,
            now: now(),
          })
          sendJson(res, 200, {
            ok: true,
            path: result.path,
            count: result.count,
            exportedAt: result.bundle.exportedAt,
          })
          return
        }
        if (route === '/import') {
          const bundle = typeof body.bundleText === 'string' ? body.bundleText : body.bundle
          if (bundle === undefined || bundle === null) throw new TypeError('bundleText or bundle is required')
          const result = importBundle(store, workspace, bundle, {
            conflict: body.conflict ?? 'skip',
            now: now(),
          })
          sendJson(res, 200, { ok: true, ...result })
          return
        }
      }

      const knownRoute = ['/workspaces', '/dashboard', '/archive', '/workspace/archive', '/workspace/restore', '/workspace/delete', '/memories', '/memories/batch', '/memory', '/memory/update', '/memory/delete', '/memory/archive', '/memory/restore', '/memory/pin', '/export', '/import', '/supplement/workspaces', '/supplement/models', '/supplement/status', '/supplement/start', '/supplement/cancel'].includes(route)
      if (knownRoute) {
        sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: `method ${method} is not allowed for ${route}` } })
        return
      }
      sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `unknown dsh-memory endpoint: ${route}` } })
    } catch (error) {
      const status = statusForError(error)
      const code = error?.code ?? (error instanceof TypeError ? 'INVALID_ARGUMENT' : 'INTERNAL_ERROR')
      const message = status >= 500 && !error?.code
        ? 'dsh-memory request failed'
        : String(error?.message ?? 'dsh-memory request failed')
      if (status >= 500) {
        try { console.warn('[dsh-memory] web API error:', error?.message ?? error) } catch {}
      }
      sendJson(res, status, { ok: false, error: { code, message } })
    }
  }
}

export function registerMemoryRoutes(webServer, options) {
  if (!webServer || typeof webServer.register !== 'function') return undefined
  return webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: createMemoryApiHandler(options),
  })
}
