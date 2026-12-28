import { randomBytes } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const STATE_SCHEMA_VERSION = 1
export const MEMORY_TYPES = Object.freeze(['project', 'reference', 'feedback'])
export const MEMORY_STATES = Object.freeze(['active', 'archived'])
export const MEMORY_INDEX = 'MEMORY.md'
export const DEFAULT_MAX_ACTIVE_MEMORIES = 200

const MAX_TITLE_CHARS = 200
const MAX_DESCRIPTION_CHARS = 320
const MAX_CONTENT_CHARS = 100_000
const MAX_TAGS = 16
const MAX_TAG_CHARS = 40
const MAX_SEARCH_LIMIT = 25
const ARCHIVE_WEIGHT = 0.85

/**
 * The DSH profile's storage directory. DSH_HOME is set by the desktop app.
 * Nothing here ever points at `~/.claude`, `~/.codex`, or any other agent's data.
 */
export function defaultDataDir(env = process.env) {
  const home = typeof env?.DSH_HOME === 'string' && env.DSH_HOME.trim()
    ? env.DSH_HOME.trim()
    : path.join(os.homedir(), '.dsh')
  return path.join(home, 'storages', 'dsh-memory')
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function errorWithCode(message, code, extra = {}) {
  const error = new Error(message)
  error.code = code
  Object.assign(error, extra)
  return error
}

function assertSafeName(value, label) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 180) {
    throw new TypeError(`${label} must be a non-empty string of at most 180 characters`)
  }
  if (value === '.' || value === '..' || value.endsWith('.') || value.endsWith(' ')) {
    throw new TypeError(`${label} is not a safe path name: ${JSON.stringify(value)}`)
  }
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(value)) {
    throw new TypeError(`${label} contains a path separator or reserved character`)
  }
}

export function writeFileAtomic(file, text) {
  mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(temporary, text, 'utf8')
  try {
    renameSync(temporary, file)
  } catch (error) {
    // Windows can refuse a rename over an existing read-only-ish file. Fall
    // back to unlink-and-rename; both paths keep the temporary in the same dir.
    if (process.platform === 'win32' && ['EEXIST', 'EPERM', 'EACCES'].includes(error?.code)) {
      try {
        unlinkSync(file)
        renameSync(temporary, file)
        return
      } catch (fallbackError) {
        try { unlinkSync(temporary) } catch {}
        throw fallbackError
      }
    }
    try { unlinkSync(temporary) } catch {}
    throw error
  }
}

function parseScalar(raw) {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('"') || value.startsWith('[') || value.startsWith('{')) {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  if (value === 'true') return true
  if (value === 'false') return false
  return value
}

/** Read the deliberately small frontmatter dialect written by serializeMemory. */
export function parseFrontmatter(text) {
  const normalized = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return { attributes: {}, body: normalized }
  const closing = normalized.indexOf('\n---', 4)
  if (closing === -1) return { attributes: {}, body: normalized }
  const header = normalized.slice(4, closing)
  let body = normalized.slice(closing + 4)
  if (body.startsWith('\n')) body = body.slice(1)
  const attributes = {}
  for (const line of header.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const colon = line.indexOf(':')
    if (colon < 1) continue
    attributes[line.slice(0, colon).trim()] = parseScalar(line.slice(colon + 1))
  }
  return { attributes, body }
}

export function normalizeTags(tags) {
  if (tags === undefined || tags === null) return []
  if (!Array.isArray(tags)) throw new TypeError('tags must be an array of strings')
  const result = []
  const seen = new Set()
  for (const raw of tags) {
    if (typeof raw !== 'string') continue
    const value = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_CHARS)
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
    if (result.length >= MAX_TAGS) break
  }
  return result
}

export function normalizeTitle(value) {
  if (typeof value !== 'string') throw new TypeError('title must be a string')
  const title = value.trim().replace(/\s+/g, ' ').slice(0, MAX_TITLE_CHARS)
  if (!title) throw new TypeError('title must not be empty')
  return title
}

export function normalizeContent(value) {
  if (typeof value !== 'string') throw new TypeError('content must be a string')
  const content = value.replace(/\r\n/g, '\n').trim()
  if (!content) throw new TypeError('content must not be empty')
  if (content.length > MAX_CONTENT_CHARS) {
    throw new TypeError(`content must be at most ${MAX_CONTENT_CHARS} characters`)
  }
  return content
}

export function normalizeType(value, fallback = 'project') {
  if (value === undefined || value === null || value === '') return fallback
  if (!MEMORY_TYPES.includes(value)) {
    throw new TypeError(`type must be one of: ${MEMORY_TYPES.join(', ')}`)
  }
  return value
}

/** A compact one-line description derived from Markdown content. */
export function deriveDescription(content) {
  const candidate = String(content ?? '')
    .split(/\r?\n/)
    .map(line => line.replace(/^\s{0,3}#{1,6}\s+/, '').trim())
    .find(line => line.length > 0) ?? ''
  const flattened = candidate
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!flattened) return 'No description.'
  return flattened.length > MAX_DESCRIPTION_CHARS
    ? `${flattened.slice(0, MAX_DESCRIPTION_CHARS - 1)}…`
    : flattened
}

export function normalizeDescription(value, content) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return deriveDescription(content)
  }
  const flattened = String(value).replace(/\s+/g, ' ').trim()
  return flattened.length > MAX_DESCRIPTION_CHARS
    ? `${flattened.slice(0, MAX_DESCRIPTION_CHARS - 1)}…`
    : flattened
}

function slugify(title) {
  const slug = String(title)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  return slug || 'memory'
}

export function normalizeMemoryId(rawId) {
  if (typeof rawId !== 'string') throw new TypeError('memory id must be a string')
  let id = rawId.trim()
  if (id.toLowerCase().endsWith('.md')) id = id.slice(0, -3)
  assertSafeName(id, 'memory id')
  return id
}

export function serializeMemory(memory) {
  const tags = normalizeTags(memory.tags)
  const lines = [
    '---',
    `name: ${JSON.stringify(memory.title)}`,
    `description: ${JSON.stringify(memory.description)}`,
    `type: ${JSON.stringify(memory.type)}`,
    `tags: ${JSON.stringify(tags)}`,
    `createdAt: ${JSON.stringify(memory.createdAt)}`,
    `updatedAt: ${JSON.stringify(memory.updatedAt)}`,
    `originSessionId: ${JSON.stringify(memory.originSessionId ?? '')}`,
    ...(memory.pinned === true ? [`pinned: ${JSON.stringify(true)}`] : []),
    ...(memory.archivedAt ? [`archivedAt: ${JSON.stringify(memory.archivedAt)}`] : []),
    '---',
    '',
    memory.content.trim(),
    '',
  ]
  return lines.join('\n')
}

function parseMemoryRecord(id, text, state = 'active') {
  const { attributes, body } = parseFrontmatter(text)
  const title = typeof attributes.name === 'string' && attributes.name.trim()
    ? attributes.name.trim()
    : id
  const type = MEMORY_TYPES.includes(attributes.type) ? attributes.type : 'project'
  let tags = []
  if (Array.isArray(attributes.tags)) tags = normalizeTags(attributes.tags)
  else if (typeof attributes.tags === 'string') tags = normalizeTags(attributes.tags.split(','))
  return {
    id,
    title,
    description: typeof attributes.description === 'string' && attributes.description.trim()
      ? attributes.description.trim()
      : deriveDescription(body),
    type,
    tags,
    createdAt: typeof attributes.createdAt === 'string' ? attributes.createdAt : '',
    updatedAt: typeof attributes.updatedAt === 'string' ? attributes.updatedAt : '',
    originSessionId: typeof attributes.originSessionId === 'string' ? attributes.originSessionId : '',
    pinned: attributes.pinned === true,
    state,
    archivedAt: state === 'archived' && typeof attributes.archivedAt === 'string' ? attributes.archivedAt : '',
    content: body.replace(/^\n+/, '').trimEnd(),
  }
}

function normalizeMaxActive(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_MAX_ACTIVE_MEMORIES
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return DEFAULT_MAX_ACTIVE_MEMORIES
  return Math.max(1, Math.min(5000, Math.trunc(numeric)))
}

function normalizeTimestamp(value, fallback) {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) {
    return new Date(Date.parse(value)).toISOString()
  }
  return fallback
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let position = 0
  while ((position = haystack.indexOf(needle, position)) !== -1) {
    count += 1
    position += Math.max(1, needle.length)
  }
  return count
}

function searchTerms(query) {
  const terms = new Set()
  for (const part of query.toLowerCase().split(/[^\p{L}\p{N}_]+/u)) {
    if (!part) continue
    if (/^[\p{Script=Han}]+$/u.test(part)) {
      if (part.length <= 2) terms.add(part)
      else {
        for (let index = 0; index < part.length - 1; index += 1) {
          terms.add(part.slice(index, index + 2))
        }
      }
    } else {
      terms.add(part)
    }
  }
  return [...terms].filter(Boolean)
}

function makeSnippet(content, terms) {
  const lower = content.toLowerCase()
  let first = -1
  for (const term of terms) {
    const index = lower.indexOf(term)
    if (index !== -1 && (first === -1 || index < first)) first = index
  }
  const start = first === -1 ? 0 : Math.max(0, first - 70)
  const end = Math.min(content.length, start + 260)
  let snippet = content.slice(start, end).replace(/\s+/g, ' ').trim()
  if (start > 0) snippet = `…${snippet}`
  if (end < content.length) snippet = `${snippet}…`
  return snippet
}

export class MemoryStore {
  constructor({ rootDir = defaultDataDir(), now = () => Date.now(), maxActiveMemories = DEFAULT_MAX_ACTIVE_MEMORIES } = {}) {
    this.rootDir = path.resolve(rootDir)
    this.now = typeof now === 'function' ? now : () => now
    this.maxActiveMemories = normalizeMaxActive(maxActiveMemories)
    this.stateCache = undefined
  }

  get statePath() {
    return path.join(this.rootDir, 'state.json')
  }

  /**
   * The install boundary is the persisted first-apply time, in epoch ms.
   * Sessions whose `header.createdAt` is older never receive memory services.
   */
  ensureState() {
    if (this.stateCache) return this.stateCache
    const file = this.statePath
    let text
    try {
      text = readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return this._createState()
      throw error
    }
    try {
      const parsed = JSON.parse(text)
      if (!isRecord(parsed) || parsed.schemaVersion !== STATE_SCHEMA_VERSION || !Number.isFinite(parsed.installedAt)) {
        throw new Error('invalid dsh-memory state')
      }
      this.stateCache = {
        schemaVersion: STATE_SCHEMA_VERSION,
        installedAt: parsed.installedAt,
        sessions: isRecord(parsed.sessions) ? parsed.sessions : {},
      }
      return this.stateCache
    } catch {
      // Fail closed: a damaged boundary must never be guessed or reset to the
      // epoch. Move it aside and start a new (later) installation boundary.
      const backup = `${file}.invalid-${this.now()}.bak`
      try {
        renameSync(file, backup)
      } catch {
        // Best effort only; the new boundary is still later than the old one.
      }
      console.warn(`[dsh-memory] invalid state file moved to ${backup}; starting a new installation boundary`)
      return this._createState()
    }
  }

  _createState() {
    mkdirSync(this.rootDir, { recursive: true })
    const state = { schemaVersion: STATE_SCHEMA_VERSION, installedAt: this.now(), sessions: {} }
    try {
      writeFileSync(this.statePath, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
    } catch (error) {
      if (error?.code === 'EEXIST') {
        this.stateCache = undefined
        return this.ensureState()
      }
      throw error
    }
    this.stateCache = state
    return state
  }

  _saveState() {
    const state = this.stateCache ?? this.ensureState()
    writeFileAtomic(this.statePath, `${JSON.stringify(state, null, 2)}\n`)
  }

  get installedAt() {
    return this.ensureState().installedAt
  }

  getSessionCursor(sessionId) {
    const entry = this.ensureState().sessions[sessionId]
    if (!isRecord(entry)) return 0
    return Number.isInteger(entry.cursor) && entry.cursor >= 0 ? entry.cursor : 0
  }

  setSessionCursor(sessionId, cursor) {
    if (typeof sessionId !== 'string' || !sessionId) throw new TypeError('sessionId must be a non-empty string')
    if (!Number.isInteger(cursor) || cursor < 0) throw new TypeError('cursor must be a non-negative integer')
    const state = this.ensureState()
    state.sessions[sessionId] = { cursor, updatedAt: new Date(this.now()).toISOString() }
    this._saveState()
  }

  workspaceDir(workspaceId) {
    assertSafeName(workspaceId, 'workspace id')
    return path.join(this.rootDir, 'workspaces', workspaceId)
  }

  memoryDir(workspaceId) {
    return path.join(this.workspaceDir(workspaceId), 'memory')
  }

  archiveDir(workspaceId) {
    return path.join(this.workspaceDir(workspaceId), 'archive')
  }

  ensureWorkspace(workspace) {
    if (!isRecord(workspace) || typeof workspace.id !== 'string') {
      throw new TypeError('workspace must carry an id')
    }
    const id = workspace.id
    const dir = this.workspaceDir(id)
    const memoryDir = path.join(dir, 'memory')
    mkdirSync(memoryDir, { recursive: true })
    const metaFile = path.join(dir, 'workspace.json')
    let previous
    try {
      previous = JSON.parse(readFileSync(metaFile, 'utf8'))
    } catch {
      previous = undefined
    }
    const nowIso = new Date(this.now()).toISOString()
    const next = {
      schemaVersion: 1,
      workspaceId: id,
      path: typeof workspace.path === 'string' ? workspace.path : null,
      title: typeof workspace.title === 'string' ? workspace.title : null,
      createdAt: previous?.createdAt ?? (typeof workspace.createdAt === 'string' ? workspace.createdAt : nowIso),
      updatedAt: previous?.updatedAt ?? nowIso,
    }
    if (!previous || previous.path !== next.path || previous.title !== next.title) {
      next.updatedAt = nowIso
    }
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      writeFileAtomic(metaFile, `${JSON.stringify(next, null, 2)}\n`)
    }
    if (!existsSync(path.join(memoryDir, MEMORY_INDEX))) this.rebuildIndex(id)
    return { dir, memoryDir, meta: next }
  }

  _listFrom(workspaceId, state) {
    const dir = state === 'archived' ? this.archiveDir(workspaceId) : this.memoryDir(workspaceId)
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch (error) {
      if (error?.code === 'ENOENT') return []
      throw error
    }
    const memories = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const name = entry.name
      if (name.startsWith('.') || name.toLowerCase() === 'memory.md' || !name.toLowerCase().endsWith('.md')) continue
      const id = name.slice(0, -3)
      try {
        memories.push(parseMemoryRecord(id, readFileSync(path.join(dir, name), 'utf8'), state))
      } catch {
        // A half-written foreign file should not take down memory operations.
      }
    }
    memories.sort((a, b) => {
      const time = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      return Number.isFinite(time) && time !== 0 ? time : a.id.localeCompare(b.id)
    })
    return memories
  }

  /** Active memories only. Archived memories live in a separate tier. */
  listMemories(workspaceId) {
    return this._listFrom(workspaceId, 'active')
  }

  listArchivedMemories(workspaceId) {
    return this._listFrom(workspaceId, 'archived')
  }

  listAllMemories(workspaceId) {
    return [...this.listMemories(workspaceId), ...this.listArchivedMemories(workspaceId)]
      .sort((a, b) => {
        const time = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        return Number.isFinite(time) && time !== 0 ? time : a.id.localeCompare(b.id)
      })
  }

  readMemory(workspaceId, rawId, { state = 'active' } = {}) {
    const id = normalizeMemoryId(rawId)
    const dir = state === 'archived' ? this.archiveDir(workspaceId) : this.memoryDir(workspaceId)
    try {
      return parseMemoryRecord(id, readFileSync(path.join(dir, `${id}.md`), 'utf8'), state)
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }

  readMemoryAny(workspaceId, rawId) {
    return this.readMemory(workspaceId, rawId, { state: 'active' })
      ?? this.readMemory(workspaceId, rawId, { state: 'archived' })
  }

  stats(workspaceId, { maxActiveMemories = this.maxActiveMemories } = {}) {
    const active = this.listMemories(workspaceId)
    const archived = this.listArchivedMemories(workspaceId)
    return {
      activeCount: active.length,
      archivedCount: archived.length,
      pinnedCount: active.filter(memory => memory.pinned).length,
      maxActiveMemories: normalizeMaxActive(maxActiveMemories),
    }
  }

  _newMemoryId(workspaceId, title) {
    const slug = slugify(title)
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const id = `${slug}-${randomBytes(4).toString('hex')}`
      if (!existsSync(path.join(this.memoryDir(workspaceId), `${id}.md`))
        && !existsSync(path.join(this.archiveDir(workspaceId), `${id}.md`))) return id
    }
    return `memory-${randomBytes(12).toString('hex')}`
  }

  _duplicateTitle(workspaceId, title, exceptId) {
    const needle = title.toLowerCase()
    const exceptKey = typeof exceptId === 'string' ? exceptId.toLowerCase() : null
    return this.listAllMemories(workspaceId).find(memory => (
      (exceptKey === null || memory.id.toLowerCase() !== exceptKey)
      && memory.title.toLowerCase() === needle
    ))
  }

  _memoryFile(workspaceId, id, state = 'active') {
    const dir = state === 'archived' ? this.archiveDir(workspaceId) : this.memoryDir(workspaceId)
    return path.join(dir, `${id}.md`)
  }

  _writeInState(workspaceId, memory, state) {
    const target = this._memoryFile(workspaceId, memory.id, state)
    const other = this._memoryFile(workspaceId, memory.id, state === 'archived' ? 'active' : 'archived')
    writeFileAtomic(target, serializeMemory(memory))
    if (existsSync(other)) {
      try {
        unlinkSync(other)
      } catch (error) {
        // Keep the two tiers mutually exclusive; a stale duplicate in the
        // old tier would make the same id appear twice.
        try { unlinkSync(target) } catch {}
        throw error
      }
    }
    return memory
  }

  _moveToArchive(workspaceId, memory, stamp) {
    const archived = { ...memory, state: 'archived', archivedAt: stamp }
    mkdirSync(this.archiveDir(workspaceId), { recursive: true })
    return this._writeInState(workspaceId, archived, 'archived')
  }

  /**
   * Archive least-recently-updated unpinned memories until the active tier is
   * at or below `maxActive`. Pinned memories are never evicted automatically.
   */
  _evictOldest(workspaceId, { maxActive, reportedLimit, onEvict } = {}) {
    // Internal callers pass maxActive - 1 to make room for one memory. That
    // value can legitimately be 0 when the configured limit is 1, so do not
    // use normalizeMaxActive (which clamps to 1) here.
    const rawLimit = maxActive === undefined || maxActive === null ? this.maxActiveMemories : maxActive
    const numericLimit = Number(rawLimit)
    const limit = Number.isFinite(numericLimit) ? Math.max(0, Math.min(5000, Math.trunc(numericLimit))) : DEFAULT_MAX_ACTIVE_MEMORIES
    const displayLimit = reportedLimit === undefined ? limit : Math.max(1, Math.min(5000, Math.trunc(Number(reportedLimit)) || 1))
    const active = this.listMemories(workspaceId)
    const overflow = Math.max(0, active.length - limit)
    if (overflow === 0) return []
    const candidates = active
      .filter(memory => !memory.pinned)
      .sort((a, b) => (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0) || a.id.localeCompare(b.id))
    const pinnedCount = active.filter(memory => memory.pinned).length
    if (candidates.length < overflow) {
      // Check the whole eviction plan up front so a capacity failure never
      // leaves the workspace with a half-applied archive.
      throw errorWithCode(
        `The active tier limit of ${displayLimit} cannot be respected: the workspace has ${active.length} active memories, of which ${pinnedCount} are pinned. Unpin or archive a memory first.`,
        'CAPACITY_REACHED',
        { limit: displayLimit, active: active.length, pinned: pinnedCount, overflow },
      )
    }
    const archived = []
    for (const candidate of candidates.slice(0, overflow)) {
      const archivedMemory = this._moveToArchive(workspaceId, candidate, new Date(this.now()).toISOString())
      archived.push(archivedMemory)
      if (typeof onEvict === 'function') onEvict(archivedMemory)
    }
    return archived
  }

  createMemory(workspaceId, input, { sessionId = '', pinned = false, maxActiveMemories, onEvict } = {}) {
    if (!isRecord(input)) throw new TypeError('memory input must be an object')
    const title = normalizeTitle(input.title)
    const content = normalizeContent(input.content)
    const type = normalizeType(input.type)
    const description = normalizeDescription(input.description, content)
    const tags = normalizeTags(input.tags)
    const duplicate = this._duplicateTitle(workspaceId, title)
    if (duplicate) {
      throw errorWithCode(
        `A memory titled "${duplicate.title}" already exists with id "${duplicate.id}". Pass that id to update it instead of creating a duplicate.`,
        'DUPLICATE_TITLE',
        { memoryId: duplicate.id },
      )
    }
    const maxActive = normalizeMaxActive(maxActiveMemories ?? this.maxActiveMemories)
    this._evictOldest(workspaceId, { maxActive: maxActive - 1, reportedLimit: maxActive, onEvict })
    mkdirSync(this.memoryDir(workspaceId), { recursive: true })
    const id = this._newMemoryId(workspaceId, title)
    const stamp = new Date(this.now()).toISOString()
    const memory = {
      id,
      title,
      description,
      type,
      tags,
      createdAt: stamp,
      updatedAt: stamp,
      originSessionId: typeof sessionId === 'string' ? sessionId : '',
      pinned: pinned === true || input.pinned === true,
      state: 'active',
      archivedAt: '',
      content,
    }
    writeFileAtomic(path.join(this.memoryDir(workspaceId), `${id}.md`), serializeMemory(memory))
    this.rebuildIndex(workspaceId)
    return memory
  }

  updateMemory(workspaceId, rawId, patch = {}, { sessionId = '', maxActiveMemories, onEvict } = {}) {
    const id = normalizeMemoryId(rawId)
    const active = this.readMemory(workspaceId, id, { state: 'active' })
    const archived = active ? null : this.readMemory(workspaceId, id, { state: 'archived' })
    const existing = active ?? archived
    if (!existing) {
      throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
    }
    const restoring = !active && Boolean(archived)
    const title = patch.title === undefined ? existing.title : normalizeTitle(patch.title)
    const content = patch.content === undefined ? existing.content : normalizeContent(patch.content)
    const type = patch.type === undefined ? existing.type : normalizeType(patch.type)
    const tags = patch.tags === undefined ? existing.tags : normalizeTags(patch.tags)
    const description = patch.description === undefined
      ? (patch.content === undefined ? existing.description : deriveDescription(content))
      : normalizeDescription(patch.description, content)
    if (title.toLowerCase() !== existing.title.toLowerCase()) {
      const duplicate = this._duplicateTitle(workspaceId, title, id)
      if (duplicate) {
        throw errorWithCode(
          `A memory titled "${duplicate.title}" already exists with id "${duplicate.id}".`,
          'DUPLICATE_TITLE',
          { memoryId: duplicate.id },
        )
      }
    }
    if (restoring) {
      const maxActive = normalizeMaxActive(maxActiveMemories ?? this.maxActiveMemories)
      this._evictOldest(workspaceId, { maxActive: maxActive - 1, reportedLimit: maxActive, onEvict })
    }
    const memory = {
      ...existing,
      title,
      description,
      type,
      tags,
      content,
      pinned: patch.pinned === undefined ? existing.pinned === true : patch.pinned === true,
      state: 'active',
      archivedAt: '',
      updatedAt: new Date(this.now()).toISOString(),
      originSessionId: existing.originSessionId || (typeof sessionId === 'string' ? sessionId : ''),
    }
    this._writeInState(workspaceId, memory, 'active')
    this.rebuildIndex(workspaceId)
    return memory
  }

  archiveMemory(workspaceId, rawId, { rebuild = true } = {}) {
    const id = normalizeMemoryId(rawId)
    const memory = this.readMemory(workspaceId, id, { state: 'active' })
    if (memory) {
      const archived = this._moveToArchive(workspaceId, memory, new Date(this.now()).toISOString())
      if (rebuild) this.rebuildIndex(workspaceId)
      return archived
    }
    const alreadyArchived = this.readMemory(workspaceId, id, { state: 'archived' })
    if (alreadyArchived) return alreadyArchived
    throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
  }

  restoreMemory(workspaceId, rawId, { maxActiveMemories, onEvict, rebuild = true } = {}) {
    const id = normalizeMemoryId(rawId)
    const archived = this.readMemory(workspaceId, id, { state: 'archived' })
    if (!archived) {
      const active = this.readMemory(workspaceId, id, { state: 'active' })
      if (active) return active
      throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
    }
    const maxActive = normalizeMaxActive(maxActiveMemories ?? this.maxActiveMemories)
    this._evictOldest(workspaceId, { maxActive: maxActive - 1, reportedLimit: maxActive, onEvict })
    const memory = {
      ...archived,
      state: 'active',
      archivedAt: '',
      updatedAt: new Date(this.now()).toISOString(),
    }
    this._writeInState(workspaceId, memory, 'active')
    if (rebuild) this.rebuildIndex(workspaceId)
    return memory
  }

  setPinned(workspaceId, rawId, pinned, { rebuild = true } = {}) {
    const id = normalizeMemoryId(rawId)
    const active = this.readMemory(workspaceId, id, { state: 'active' })
    const existing = active ?? this.readMemory(workspaceId, id, { state: 'archived' })
    if (!existing) {
      throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
    }
    const memory = { ...existing, pinned: pinned === true }
    this._writeInState(workspaceId, memory, existing.state)
    if (rebuild) this.rebuildIndex(workspaceId)
    return memory
  }

  /**
   * Insert an already-validated record with its original id/timestamps. Used
   * by import; normal writes go through createMemory/updateMemory.
   */
  putMemory(workspaceId, input, { state = 'active' } = {}) {
    if (!isRecord(input)) throw new TypeError('memory record must be an object')
    if (!MEMORY_STATES.includes(state)) throw new TypeError(`state must be one of: ${MEMORY_STATES.join(', ')}`)
    const id = normalizeMemoryId(input.id)
    const title = normalizeTitle(input.title)
    const content = normalizeContent(input.content)
    const type = normalizeType(input.type)
    const description = normalizeDescription(input.description, content)
    const tags = normalizeTags(input.tags)
    const duplicate = this._duplicateTitle(workspaceId, title, id)
    if (duplicate) {
      throw errorWithCode(
        `A memory titled "${duplicate.title}" already exists with id "${duplicate.id}".`,
        'DUPLICATE_TITLE',
        { memoryId: duplicate.id },
      )
    }
    const nowIso = new Date(this.now()).toISOString()
    const createdAt = normalizeTimestamp(input.createdAt, nowIso)
    const updatedAt = normalizeTimestamp(input.updatedAt, createdAt)
    const archivedAt = state === 'archived' ? normalizeTimestamp(input.archivedAt, updatedAt) : ''
    const memory = {
      id,
      title,
      description,
      type,
      tags,
      content,
      createdAt,
      updatedAt,
      originSessionId: typeof input.originSessionId === 'string' ? input.originSessionId : '',
      pinned: input.pinned === true,
      state,
      archivedAt,
    }
    this._writeInState(workspaceId, memory, state)
    return memory
  }

  enforceActiveCapacity(workspaceId, { maxActiveMemories, onEvict } = {}) {
    const maxActive = normalizeMaxActive(maxActiveMemories ?? this.maxActiveMemories)
    const archived = this._evictOldest(workspaceId, { maxActive, onEvict })
    if (archived.length > 0) this.rebuildIndex(workspaceId)
    return archived
  }

  deleteMemory(workspaceId, rawId, { state = 'active', rebuild = true } = {}) {
    const id = normalizeMemoryId(rawId)
    const states = state === 'any' ? ['active', 'archived'] : [state]
    let deleted = false
    for (const tier of states) {
      if (!MEMORY_STATES.includes(tier)) throw new TypeError(`state must be one of: active, archived, any`)
      const file = this._memoryFile(workspaceId, id, tier)
      if (!existsSync(file)) continue
      // On Windows, Node's recursive rmSync can crash on non-ASCII file names.
      // A single unlink is enough here and keeps CJK memory titles working.
      unlinkSync(file)
      deleted = true
      if (state !== 'any') break
    }
    if (deleted && rebuild) this.rebuildIndex(workspaceId)
    return deleted
  }

  rebuildIndex(workspaceId) {
    const memories = this.listMemories(workspaceId)
    const lines = [
      '# Workspace memory',
      '',
      '> Generated by dsh-memory. It is rebuilt from `memory/*.md`; edit memories with the memory tools.',
      '',
    ]
    if (memories.length === 0) {
      lines.push('_No memories yet._', '')
    } else {
      const labels = { project: 'Project', reference: 'Reference', feedback: 'Feedback' }
      for (const type of MEMORY_TYPES) {
        const group = memories.filter(memory => memory.type === type)
        if (group.length === 0) continue
        lines.push(`## ${labels[type]}`, '')
        for (const memory of group) {
          const title = memory.title.replace(/\s+/g, ' ').trim()
          const description = (memory.description || 'No description.').replace(/\s+/g, ' ').trim()
          const day = /^\d{4}-\d{2}-\d{2}/.test(memory.updatedAt) ? memory.updatedAt.slice(0, 10) : 'unknown'
          lines.push(`- [${memory.id}] ${title} — ${description} (updated ${day})`)
        }
        lines.push('')
      }
    }
    lines.push(`Generated at ${new Date(this.now()).toISOString()} by dsh-memory.`)
    const text = `${lines.join('\n')}\n`
    writeFileAtomic(path.join(this.memoryDir(workspaceId), MEMORY_INDEX), text)
    const entriesFile = path.join(this.workspaceDir(workspaceId), 'index', 'entries.json')
    writeFileAtomic(entriesFile, `${JSON.stringify({
      schemaVersion: 1,
      generatedAt: new Date(this.now()).toISOString(),
      entries: memories.map(({ content: _content, ...rest }) => rest),
    }, null, 2)}\n`)
    return { text, memories }
  }

  readIndex(workspaceId) {
    const file = path.join(this.memoryDir(workspaceId), MEMORY_INDEX)
    try {
      return readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      return this.rebuildIndex(workspaceId).text
    }
  }

  searchMemories(workspaceId, query, { limit = 8, type, states = ['active', 'archived'] } = {}) {
    const rawQuery = String(query ?? '').trim()
    if (!rawQuery) throw new TypeError('query must not be empty')
    const numericLimit = Number(limit)
    const boundedLimit = Number.isFinite(numericLimit)
      ? Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.trunc(numericLimit)))
      : 8
    const filterType = type === undefined || type === null || type === '' ? undefined : normalizeType(type)
    const terms = searchTerms(rawQuery)
    const phrase = rawQuery.toLowerCase()
    const wantedStates = Array.isArray(states) ? states.filter(state => MEMORY_STATES.includes(state)) : MEMORY_STATES
    const candidates = this.listAllMemories(workspaceId)
      .filter(memory => (!filterType || memory.type === filterType) && wantedStates.includes(memory.state))
    const matches = []
    for (const memory of candidates) {
      const fields = [
        [memory.title, 5],
        [memory.description, 3],
        [memory.tags.join(' '), 4],
        [memory.content, 1],
      ]
      let score = 0
      let matched = 0
      for (const term of terms) {
        let found = false
        for (const [field, weight] of fields) {
          const count = countOccurrences(field.toLowerCase(), term)
          if (count > 0) {
            found = true
            score += weight * (1 + Math.log2(count))
          }
        }
        if (found) matched += 1
      }
      if (matched === 0) continue
      const coverage = matched / terms.length
      score += coverage * 3
      if (coverage === 1) score += 2
      if (memory.title.toLowerCase().includes(phrase)) score += 6
      else if (memory.description.toLowerCase().includes(phrase)) score += 2
      if (memory.state === 'archived') score *= ARCHIVE_WEIGHT
      matches.push({
        id: memory.id,
        title: memory.title,
        description: memory.description,
        type: memory.type,
        tags: memory.tags,
        updatedAt: memory.updatedAt,
        pinned: memory.pinned,
        state: memory.state,
        score: Math.round(score * 100) / 100,
        snippet: makeSnippet(memory.content, terms),
        match: 'keyword',
      })
    }
    matches.sort((a, b) => b.score - a.score || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.id.localeCompare(b.id))
    return { query: rawQuery, total: matches.length, matches: matches.slice(0, boundedLimit) }
  }
}
