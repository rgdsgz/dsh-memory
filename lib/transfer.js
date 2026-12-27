import { existsSync, mkdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  errorWithCode,
  MEMORY_STATES,
  normalizeContent,
  normalizeDescription,
  normalizeMemoryId,
  normalizeTags,
  normalizeTitle,
  normalizeType,
  writeFileAtomic,
} from './store.js'

export const EXPORT_FORMAT = 'dsh-memory-export'
export const EXPORT_SCHEMA_VERSION = 1
export const EXPORT_GENERATOR = Object.freeze({ name: '@rgdsgz/dsh-memory', version: '0.2.0' })
export const MAX_IMPORT_MEMORIES = 5000
export const MAX_IMPORT_BYTES = 32 * 1024 * 1024
export const MAX_IMPORT_CHARS = 16_000_000
export const MAX_EXPORT_MEMORIES = 5000

function safeFilePart(value) {
  const cleaned = String(value ?? '')
    .normalize('NFKC')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return cleaned || 'workspace'
}

function timestampForFile(now) {
  return new Date(now).toISOString().slice(0, 19).replace(/[:T]/g, '-')
}

function expandHome(value) {
  if (value === '~') return os.homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(os.homedir(), value.slice(2))
  return value
}

export function defaultExportPath(store, workspace, now = Date.now()) {
  const name = `dsh-memory-${safeFilePart(workspace?.title || workspace?.id)}-${timestampForFile(now)}.json`
  return path.join(store.rootDir, 'exports', name)
}

/**
 * Resolve a user-chosen export file. A directory (existing, trailing slash, or
 * no extension) receives the default timestamped filename.
 */
export function resolveExportPath(targetPath, { store, workspace, now = Date.now() } = {}) {
  const fallback = defaultExportPath(store, workspace, now)
  let raw = typeof targetPath === 'string' ? targetPath.trim() : ''
  if (!raw) return fallback
  if (raw.includes('\0')) throw new TypeError('export path must not contain a NUL character')
  raw = expandHome(raw)
  let resolved = path.isAbsolute(raw) ? path.normalize(raw) : path.resolve(os.homedir(), raw)
  let treatAsDirectory = /[\\/]$/.test(raw)
  if (existsSync(resolved)) {
    try {
      if (statSync(resolved).isDirectory()) treatAsDirectory = true
    } catch {}
  }
  if (treatAsDirectory) resolved = path.join(resolved, path.basename(fallback))
  else if (path.extname(resolved) === '' && raw !== '.') resolved = `${resolved}.json`
  return resolved
}

export function buildExportBundle(store, workspace, ids, { now = Date.now() } = {}) {
  if (!Array.isArray(ids) || ids.length === 0) {
    const error = new TypeError('select at least one memory to export')
    error.code = 'EXPORT_EMPTY'
    throw error
  }
  if (ids.length > MAX_EXPORT_MEMORIES) {
    throw new TypeError(`a single export can contain at most ${MAX_EXPORT_MEMORIES} memories`)
  }
  const byId = new Map(store.listAllMemories(workspace.id).map(memory => [memory.id, memory]))
  const selected = []
  const seen = new Set()
  const missingIds = []
  for (const rawId of ids) {
    let id
    try {
      id = normalizeMemoryId(rawId)
    } catch {
      throw new TypeError(`invalid memory id: ${JSON.stringify(rawId)}`)
    }
    if (seen.has(id)) continue
    seen.add(id)
    const memory = byId.get(id)
    if (!memory) {
      missingIds.push(id)
      continue
    }
    selected.push({
      id: memory.id,
      title: memory.title,
      description: memory.description,
      type: memory.type,
      tags: memory.tags,
      content: memory.content,
      createdAt: memory.createdAt,
      updatedAt: memory.updatedAt,
      originSessionId: memory.originSessionId,
      pinned: memory.pinned === true,
      state: memory.state,
      archivedAt: memory.archivedAt ?? '',
    })
  }
  if (missingIds.length > 0) {
    throw errorWithCode(
      `these memories were not found in the workspace: ${missingIds.join(', ')}`,
      'NOT_FOUND',
      { missingIds },
    )
  }
  return {
    format: EXPORT_FORMAT,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    generator: { ...EXPORT_GENERATOR },
    source: {
      workspaceId: workspace.id,
      title: typeof workspace.title === 'string' ? workspace.title : null,
      path: typeof workspace.path === 'string' ? workspace.path : null,
    },
    memoryCount: selected.length,
    memories: selected,
  }
}

export function serializeExportBundle(bundle) {
  return `${JSON.stringify(bundle, null, 2)}\n`
}

export function exportMemoriesToFile(store, workspace, { ids, targetPath, now = Date.now() } = {}) {
  const bundle = buildExportBundle(store, workspace, ids, { now })
  const file = resolveExportPath(targetPath, { store, workspace, now })
  // Plain export: the user owns the destination and the file contains full
  // memory text, including anything the memories themselves mention.
  const parent = path.dirname(file)
  try {
    mkdirSync(parent, { recursive: true })
    writeFileAtomic(file, serializeExportBundle(bundle))
  } catch (error) {
    const detail = error?.code ? `${error.code}: ${error.message}` : (error?.message ?? String(error))
    throw errorWithCode(`could not write export file: ${detail}`, 'EXPORT_WRITE_FAILED')
  }
  return { path: file, count: bundle.memoryCount, bundle }
}

function parseTimestampOr(value, fallback) {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
    return new Date(Date.parse(value)).toISOString()
  }
  return fallback
}

/**
 * Validate an exported bundle completely before any target memory is touched.
 * Throws coded errors with a readable message; nothing is written here.
 */
export function parseImportBundle(input, { now = Date.now() } = {}) {
  let parsed = input
  if (typeof input === 'string') {
    if (Buffer.byteLength(input, 'utf8') > MAX_IMPORT_BYTES) {
      throw errorWithCode(`bundle is larger than ${MAX_IMPORT_BYTES} bytes`, 'IMPORT_TOO_LARGE')
    }
    try {
      parsed = JSON.parse(input)
    } catch {
      throw errorWithCode('bundle is not valid JSON', 'IMPORT_INVALID')
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw errorWithCode('bundle must be a JSON object', 'IMPORT_INVALID')
  }
  if (parsed.format !== EXPORT_FORMAT) {
    throw errorWithCode('this file is not a dsh-memory export bundle', 'IMPORT_INVALID')
  }
  if (parsed.schemaVersion !== EXPORT_SCHEMA_VERSION) {
    throw errorWithCode(`unsupported export schema version: ${String(parsed.schemaVersion)}`, 'IMPORT_UNSUPPORTED_VERSION')
  }
  if (!Array.isArray(parsed.memories)) {
    throw errorWithCode('bundle.memories must be an array', 'IMPORT_INVALID')
  }
  if (parsed.memories.length > MAX_IMPORT_MEMORIES) {
    throw errorWithCode(`a bundle can contain at most ${MAX_IMPORT_MEMORIES} memories`, 'IMPORT_TOO_LARGE')
  }
  const nowIso = new Date(now).toISOString()
  const items = []
  const ids = new Set()
  const titles = new Set()
  let totalChars = 0
  for (let index = 0; index < parsed.memories.length; index += 1) {
    const raw = parsed.memories[index]
    const label = `memory ${index + 1}`
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw errorWithCode(`${label} must be an object`, 'IMPORT_INVALID')
    }
    try {
      const id = normalizeMemoryId(raw.id)
      const title = normalizeTitle(raw.title)
      const content = normalizeContent(raw.content)
      const type = normalizeType(raw.type)
      const description = normalizeDescription(raw.description, content)
      const tags = normalizeTags(raw.tags)
      const state = raw.state === undefined || raw.state === null ? 'active' : raw.state
      if (!MEMORY_STATES.includes(state)) {
        throw new TypeError(`state must be one of: ${MEMORY_STATES.join(', ')}`)
      }
      if (raw.pinned !== undefined && raw.pinned !== null && typeof raw.pinned !== 'boolean') {
        throw new TypeError('pinned must be a boolean')
      }
      const idKey = id.toLowerCase()
      if (ids.has(idKey)) throw new TypeError(`duplicate memory id "${id}" in bundle`)
      const titleKey = title.toLowerCase()
      if (titles.has(titleKey)) throw new TypeError(`duplicate memory title "${title}" in bundle`)
      ids.add(idKey)
      titles.add(titleKey)
      totalChars += content.length + title.length + description.length
      if (totalChars > MAX_IMPORT_CHARS) {
        throw errorWithCode('bundle content is too large to import safely', 'IMPORT_TOO_LARGE')
      }
      const createdAt = parseTimestampOr(raw.createdAt, nowIso)
      const updatedAt = parseTimestampOr(raw.updatedAt, createdAt)
      items.push({
        id,
        title,
        description,
        type,
        tags,
        content,
        createdAt,
        updatedAt,
        originSessionId: typeof raw.originSessionId === 'string' ? raw.originSessionId : '',
        pinned: raw.pinned === true,
        state,
        archivedAt: state === 'archived' ? parseTimestampOr(raw.archivedAt, updatedAt) : '',
      })
    } catch (error) {
      if (error?.code) throw error
      throw errorWithCode(`${label} is invalid: ${error?.message ?? String(error)}`, 'IMPORT_INVALID')
    }
  }
  return {
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    source: parsed.source && typeof parsed.source === 'object' ? parsed.source : null,
    items,
  }
}

/**
 * Import memories into one workspace. Conflicts are resolved by id first and
 * then by exact title. The active cap is enforced after writes by archiving
 * the least-recently-updated unpinned memories; the plan is checked up front
 * so a capacity failure does not leave a partial import behind.
 */
export function importBundle(store, workspace, input, {
  conflict = 'skip',
  maxActiveMemories,
  now = Date.now(),
} = {}) {
  if (!['skip', 'overwrite'].includes(conflict)) {
    throw errorWithCode('conflict must be "skip" or "overwrite"', 'IMPORT_INVALID')
  }
  const parsed = parseImportBundle(input, { now })
  const workspaceId = workspace.id
  const existing = store.listAllMemories(workspaceId)
  // Memory ids are filenames on Windows (case-insensitive) and on
  // case-sensitive filesystems two ids differing only by case would still
  // collide on the user's other machine. Treat ids case-insensitively here.
  const byId = new Map(existing.map(memory => [memory.id.toLowerCase(), memory]))
  const byTitle = new Map(existing.map(memory => [memory.title.toLowerCase(), memory]))
  const plans = []
  const seenTargetIds = new Set()
  const results = []
  for (const item of parsed.items) {
    const idTarget = byId.get(item.id.toLowerCase())
    const titleTarget = byTitle.get(item.title.toLowerCase())
    const titleConflict = idTarget && titleTarget && titleTarget.id !== idTarget.id
    let target = idTarget ?? titleTarget ?? null
    if (titleConflict) {
      if (conflict === 'skip') {
        results.push({ id: item.id, title: item.title, action: 'skipped', reason: 'title-conflict' })
        continue
      }
      throw errorWithCode(
        `cannot overwrite "${item.title}": its id matches ${idTarget.id} but its title matches ${titleTarget.id}`,
        'IMPORT_CONFLICT',
      )
    }
    if (target) {
      if (conflict === 'skip') {
        results.push({
          id: target.id,
          title: item.title,
          action: 'skipped',
          reason: target.id === item.id ? 'already-exists' : 'title-exists',
        })
        continue
      }
      if (seenTargetIds.has(target.id)) {
        // Bundle ids and titles are unique, so this only happens when two
        // different incoming memories target the same local memory.
        throw errorWithCode(`two bundle memories target local memory "${target.id}"`, 'IMPORT_CONFLICT')
      }
      seenTargetIds.add(target.id)
      plans.push({
        action: 'updated',
        targetId: target.id,
        record: { ...item, id: target.id },
        state: item.state,
      })
    } else {
      plans.push({ action: 'created', targetId: item.id, record: item, state: item.state })
    }
  }

  // Pre-flight the active capacity using the post-import active set.
  const limit = Math.max(1, Math.min(5000, Number.isFinite(Number(maxActiveMemories)) ? Math.trunc(Number(maxActiveMemories)) : store.maxActiveMemories))
  const activeById = new Map(existing.filter(memory => memory.state === 'active').map(memory => [memory.id, memory]))
  for (const plan of plans) {
    if (plan.state === 'active') activeById.set(plan.targetId, plan.record)
    else activeById.delete(plan.targetId)
  }
  const overflow = Math.max(0, activeById.size - limit)
  if (overflow > 0) {
    const evictable = [...activeById.values()].filter(memory => !memory.pinned).length
    if (evictable < overflow) {
      throw errorWithCode(
        `import would exceed the active limit of ${limit} and not enough imported or existing active memories are unpinned to archive`,
        'CAPACITY_REACHED',
        { limit, overflow, evictable },
      )
    }
  }

  let completed = 0
  try {
    for (const plan of plans) {
      store.putMemory(workspaceId, plan.record, { state: plan.state })
      completed += 1
      results.push({
        id: plan.targetId,
        title: plan.record.title,
        action: plan.action,
        state: plan.state,
      })
    }
  } catch (error) {
    store.rebuildIndex(workspaceId)
    throw errorWithCode(
      `import stopped after ${completed} memory(ies): ${error?.message ?? String(error)}`,
      'IMPORT_PARTIAL',
    )
  }
  const evicted = []
  const archived = store.enforceActiveCapacity(workspaceId, {
    maxActiveMemories: limit,
    onEvict: memory => evicted.push(memory),
  })
  store.rebuildIndex(workspaceId)
  const count = action => plans.filter(plan => plan.action === action).length
  return {
    imported: count('created'),
    updated: count('updated'),
    skipped: results.filter(result => result.action === 'skipped').length,
    archived: archived.length,
    archivedIds: archived.map(memory => memory.id),
    total: parsed.items.length,
    items: results,
    evicted: evicted.map(memory => ({ id: memory.id, title: memory.title })),
  }
}
