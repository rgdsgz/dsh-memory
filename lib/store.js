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
export const MEMORY_INDEX = 'MEMORY.md'

const MAX_TITLE_CHARS = 200
const MAX_DESCRIPTION_CHARS = 320
const MAX_CONTENT_CHARS = 100_000
const MAX_TAGS = 16
const MAX_TAG_CHARS = 40
const MAX_SEARCH_LIMIT = 25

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

function writeFileAtomic(file, text) {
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

function normalizeTags(tags) {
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

function normalizeTitle(value) {
  if (typeof value !== 'string') throw new TypeError('title must be a string')
  const title = value.trim().replace(/\s+/g, ' ').slice(0, MAX_TITLE_CHARS)
  if (!title) throw new TypeError('title must not be empty')
  return title
}

function normalizeContent(value) {
  if (typeof value !== 'string') throw new TypeError('content must be a string')
  const content = value.replace(/\r\n/g, '\n').trim()
  if (!content) throw new TypeError('content must not be empty')
  if (content.length > MAX_CONTENT_CHARS) {
    throw new TypeError(`content must be at most ${MAX_CONTENT_CHARS} characters`)
  }
  return content
}

function normalizeType(value, fallback = 'project') {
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

function normalizeDescription(value, content) {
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
    '---',
    '',
    memory.content.trim(),
    '',
  ]
  return lines.join('\n')
}

function parseMemoryRecord(id, text) {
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
    content: body.replace(/^\n+/, '').trimEnd(),
  }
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
  constructor({ rootDir = defaultDataDir(), now = () => Date.now() } = {}) {
    this.rootDir = path.resolve(rootDir)
    this.now = typeof now === 'function' ? now : () => now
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

  listMemories(workspaceId) {
    let entries
    try {
      entries = readdirSync(this.memoryDir(workspaceId), { withFileTypes: true })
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
        memories.push(parseMemoryRecord(id, readFileSync(path.join(this.memoryDir(workspaceId), name), 'utf8')))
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

  readMemory(workspaceId, rawId) {
    const id = normalizeMemoryId(rawId)
    try {
      return parseMemoryRecord(id, readFileSync(path.join(this.memoryDir(workspaceId), `${id}.md`), 'utf8'))
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }

  _newMemoryId(workspaceId, title) {
    const slug = slugify(title)
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const id = `${slug}-${randomBytes(4).toString('hex')}`
      if (!existsSync(path.join(this.memoryDir(workspaceId), `${id}.md`))) return id
    }
    return `memory-${randomBytes(12).toString('hex')}`
  }

  _duplicateTitle(workspaceId, title, exceptId) {
    const needle = title.toLowerCase()
    return this.listMemories(workspaceId).find(memory => memory.id !== exceptId && memory.title.toLowerCase() === needle)
  }

  createMemory(workspaceId, input, { sessionId = '' } = {}) {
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
      content,
    }
    writeFileAtomic(path.join(this.memoryDir(workspaceId), `${id}.md`), serializeMemory(memory))
    this.rebuildIndex(workspaceId)
    return memory
  }

  updateMemory(workspaceId, rawId, patch = {}, { sessionId = '' } = {}) {
    const id = normalizeMemoryId(rawId)
    const existing = this.readMemory(workspaceId, id)
    if (!existing) {
      throw errorWithCode(`Memory "${id}" was not found in this workspace.`, 'NOT_FOUND', { memoryId: id })
    }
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
    const memory = {
      ...existing,
      title,
      description,
      type,
      tags,
      content,
      updatedAt: new Date(this.now()).toISOString(),
      originSessionId: existing.originSessionId || (typeof sessionId === 'string' ? sessionId : ''),
    }
    writeFileAtomic(path.join(this.memoryDir(workspaceId), `${id}.md`), serializeMemory(memory))
    this.rebuildIndex(workspaceId)
    return memory
  }

  deleteMemory(workspaceId, rawId) {
    const id = normalizeMemoryId(rawId)
    const file = path.join(this.memoryDir(workspaceId), `${id}.md`)
    if (!existsSync(file)) return false
    // On Windows, Node's recursive rmSync can crash on non-ASCII file names.
    // A single unlink is enough here and keeps CJK memory titles working.
    unlinkSync(file)
    this.rebuildIndex(workspaceId)
    return true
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

  searchMemories(workspaceId, query, { limit = 8, type } = {}) {
    const rawQuery = String(query ?? '').trim()
    if (!rawQuery) throw new TypeError('query must not be empty')
    const numericLimit = Number(limit)
    const boundedLimit = Number.isFinite(numericLimit)
      ? Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.trunc(numericLimit)))
      : 8
    const filterType = type === undefined || type === null || type === '' ? undefined : normalizeType(type)
    const terms = searchTerms(rawQuery)
    const phrase = rawQuery.toLowerCase()
    const candidates = this.listMemories(workspaceId).filter(memory => !filterType || memory.type === filterType)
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
      matches.push({
        id: memory.id,
        title: memory.title,
        description: memory.description,
        type: memory.type,
        tags: memory.tags,
        updatedAt: memory.updatedAt,
        score: Math.round(score * 100) / 100,
        snippet: makeSnippet(memory.content, terms),
      })
    }
    matches.sort((a, b) => b.score - a.score || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || a.id.localeCompare(b.id))
    return { query: rawQuery, total: matches.length, matches: matches.slice(0, boundedLimit) }
  }
}
