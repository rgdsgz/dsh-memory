import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { writeFileAtomic } from './store.js'

export const EMBEDDING_INDEX_SCHEMA_VERSION = 1
export const MAX_EMBEDDING_INPUT_CHARS = 8000
export const MAX_EMBEDDINGS_PER_SEARCH = 256
export const EMBEDDING_BATCH_SIZE = 16

const LEXICAL_WEIGHT = 0.55
const SEMANTIC_WEIGHT = 0.45
const MIN_SEMANTIC_COSINE = 0.05

/**
 * Normalize the embedding-related part of the plugin config. Embeddings are
 * strictly optional: an incomplete configuration disables them and search
 * stays keyword-only.
 */
export function resolveEmbeddingConfig(config = {}) {
  // Accept both the raw plugin config (`embeddingXxx` keys) and an already
  // resolved config. Internal helpers re-resolve defensively; without the
  // fallback keys an idempotent second pass would silently disable semantic
  // search.
  const rawProvider = config?.embeddingProvider ?? config?.provider
  const provider = rawProvider === 'openai-compatible' ? 'openai-compatible' : 'none'
  const rawBaseUrl = typeof config?.embeddingBaseUrl === 'string'
    ? config.embeddingBaseUrl
    : (typeof config?.baseUrl === 'string' ? config.baseUrl : '')
  const model = typeof config?.embeddingModel === 'string'
    ? config.embeddingModel
    : (typeof config?.model === 'string' ? config.model : '')
  const apiKey = typeof config?.embeddingApiKey === 'string'
    ? config.embeddingApiKey
    : (typeof config?.apiKey === 'string' ? config.apiKey : '')
  const rawTimeout = config?.embeddingTimeoutMs ?? config?.timeoutMs
  return {
    provider,
    baseUrl: rawBaseUrl.trim().replace(/\/+$/, ''),
    model: model.trim(),
    apiKey: apiKey.trim(),
    timeoutMs: Number.isFinite(Number(rawTimeout))
      ? Math.max(1000, Math.min(120000, Math.trunc(Number(rawTimeout))))
      : 20000,
  }
}

export function embeddingConfigStatus(config = {}) {
  const resolved = resolveEmbeddingConfig(config)
  if (resolved.provider !== 'openai-compatible') {
    return { enabled: false, reason: 'provider is "none"' }
  }
  const missing = []
  if (!resolved.baseUrl) missing.push('embeddingBaseUrl')
  if (!resolved.model) missing.push('embeddingModel')
  if (missing.length > 0) return { enabled: false, reason: `missing ${missing.join(', ')}` }
  return { enabled: true, reason: '' }
}

export function isEmbeddingConfigured(config = {}) {
  return embeddingConfigStatus(config).enabled
}

function embeddingEndpoint(baseUrl) {
  return /\/embeddings$/i.test(baseUrl) ? baseUrl : `${baseUrl}/embeddings`
}

/**
 * Call an OpenAI-compatible embeddings endpoint. Inputs are truncated so one
 * huge note cannot exceed the provider's per-input token limit.
 */
export async function requestEmbeddings(config, inputs, { fetchImpl = globalThis.fetch, timeoutMs } = {}) {
  const cfg = resolveEmbeddingConfig(config)
  const status = embeddingConfigStatus(cfg)
  if (!status.enabled) {
    const error = new Error(`embedding provider is not configured (${status.reason})`)
    error.code = 'EMBEDDING_NOT_CONFIGURED'
    throw error
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('the embedding fetch implementation is unavailable')
  }
  let endpoint
  try {
    const url = new URL(embeddingEndpoint(cfg.baseUrl))
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('unsupported protocol')
    endpoint = url.href
  } catch {
    const error = new Error('embeddingBaseUrl must be an http(s) URL')
    error.code = 'EMBEDDING_CONFIG_INVALID'
    throw error
  }
  if (!Array.isArray(inputs) || inputs.some(input => typeof input !== 'string')) {
    throw new TypeError('embedding inputs must be an array of strings')
  }
  const limit = Number.isFinite(Number(timeoutMs)) ? Number(timeoutMs) : cfg.timeoutMs
  const vectors = []
  for (let offset = 0; offset < inputs.length; offset += EMBEDDING_BATCH_SIZE) {
    const chunk = inputs.slice(offset, offset + EMBEDDING_BATCH_SIZE)
      .map(input => input.trim().slice(0, MAX_EMBEDDING_INPUT_CHARS) || '(empty)')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), limit)
    if (typeof timer.unref === 'function') timer.unref()
    let response
    try {
      const headers = { 'content-type': 'application/json', accept: 'application/json' }
      if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: cfg.model, input: chunk, encoding_format: 'float' }),
        signal: controller.signal,
      })
    } catch (error) {
      const detail = error?.name === 'AbortError' ? `timed out after ${limit}ms` : (error?.message ?? String(error))
      const wrapped = new Error(`embedding request failed: ${detail}`)
      wrapped.code = 'EMBEDDING_REQUEST_FAILED'
      throw wrapped
    } finally {
      clearTimeout(timer)
    }
    if (!response?.ok) {
      let detail = ''
      try {
        const text = typeof response?.text === 'function' ? await response.text() : ''
        detail = text ? `: ${String(text).replace(/\s+/g, ' ').slice(0, 300)}` : ''
      } catch {}
      const error = new Error(`embedding endpoint returned HTTP ${response?.status ?? 'error'}${detail}`)
      error.code = 'EMBEDDING_REQUEST_FAILED'
      throw error
    }
    let payload
    try {
      payload = await response.json()
    } catch {
      const error = new Error('embedding endpoint returned invalid JSON')
      error.code = 'EMBEDDING_RESPONSE_INVALID'
      throw error
    }
    const data = Array.isArray(payload?.data) ? [...payload.data] : []
    if (data.length !== chunk.length) {
      const error = new Error(`embedding endpoint returned ${data.length} vector(s) for ${chunk.length} input(s)`)
      error.code = 'EMBEDDING_RESPONSE_INVALID'
      throw error
    }
    data.sort((a, b) => (Number.isFinite(a?.index) ? a.index : 0) - (Number.isFinite(b?.index) ? b.index : 0))
    for (const item of data) {
      const raw = item?.embedding
      if (!Array.isArray(raw) || raw.length === 0 || raw.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
        const error = new Error('embedding endpoint returned an invalid vector')
        error.code = 'EMBEDDING_RESPONSE_INVALID'
        throw error
      }
      let norm = 0
      for (const value of raw) norm += value * value
      norm = Math.sqrt(norm)
      if (!Number.isFinite(norm) || norm === 0) {
        const error = new Error('embedding endpoint returned a zero-length vector')
        error.code = 'EMBEDDING_RESPONSE_INVALID'
        throw error
      }
      vectors.push(raw.map(value => value / norm))
    }
  }
  const dimensions = vectors[0]?.length ?? 0
  if (vectors.some(vector => vector.length !== dimensions)) {
    const error = new Error('embedding endpoint returned vectors with inconsistent dimensions')
    error.code = 'EMBEDDING_RESPONSE_INVALID'
    throw error
  }
  return vectors
}

export function embeddingIndexPath(store, workspaceId) {
  return path.join(store.workspaceDir(workspaceId), 'index', 'embeddings.json')
}

function freshIndex(cfg) {
  return {
    schemaVersion: EMBEDDING_INDEX_SCHEMA_VERSION,
    provider: cfg.provider,
    model: cfg.model,
    dimensions: 0,
    updatedAt: '',
    entries: {},
  }
}

function validVector(value, dimensions) {
  return Array.isArray(value)
    && value.length === dimensions
    && value.length > 0
    && value.every(number => typeof number === 'number' && Number.isFinite(number))
}

/** Read the derived vector cache. A changed model or damaged cache rebuilds lazily. */
export function readEmbeddingIndex(store, workspaceId, config) {
  const cfg = resolveEmbeddingConfig(config)
  const fresh = freshIndex(cfg)
  try {
    const parsed = JSON.parse(readFileSync(embeddingIndexPath(store, workspaceId), 'utf8'))
    if (!parsed || parsed.schemaVersion !== EMBEDDING_INDEX_SCHEMA_VERSION) return fresh
    if (parsed.provider !== cfg.provider || parsed.model !== cfg.model) return fresh
    const dimensions = Number.isInteger(parsed.dimensions) && parsed.dimensions > 0 ? parsed.dimensions : 0
    if (dimensions === 0 || !parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) return fresh
    const entries = {}
    for (const [id, entry] of Object.entries(parsed.entries)) {
      if (!entry || typeof entry.hash !== 'string' || !validVector(entry.vector, dimensions)) continue
      entries[id] = { hash: entry.hash, vector: entry.vector }
    }
    return {
      schemaVersion: EMBEDDING_INDEX_SCHEMA_VERSION,
      provider: cfg.provider,
      model: cfg.model,
      dimensions,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      entries,
    }
  } catch {
    return fresh
  }
}

export function writeEmbeddingIndex(store, workspaceId, index) {
  writeFileAtomic(embeddingIndexPath(store, workspaceId), `${JSON.stringify(index, null, 2)}\n`)
}

export function memoryEmbeddingText(memory) {
  const tags = Array.isArray(memory?.tags) ? memory.tags.join(' ') : ''
  return [memory?.title ?? '', memory?.description ?? '', tags, memory?.content ?? '']
    .join('\n')
    .slice(0, MAX_EMBEDDING_INPUT_CHARS)
}

export function memoryEmbeddingHash(memory) {
  return createHash('sha256').update(memoryEmbeddingText(memory)).digest('hex')
}

/**
 * Lazily fill the derived vector cache for the given memories. At most
 * `maxEmbeddings` missing memories are embedded per call to bound cost.
 */
export async function ensureEmbeddingIndex(store, workspaceId, config, memories, {
  fetchImpl = globalThis.fetch,
  maxEmbeddings = MAX_EMBEDDINGS_PER_SEARCH,
  timeoutMs,
} = {}) {
  const cfg = resolveEmbeddingConfig(config)
  const index = readEmbeddingIndex(store, workspaceId, cfg)
  const knownIds = new Set(memories.map(memory => memory.id))
  let changed = false
  for (const id of Object.keys(index.entries)) {
    if (!knownIds.has(id)) {
      delete index.entries[id]
      changed = true
    }
  }
  const missing = []
  for (const memory of memories) {
    const hash = memoryEmbeddingHash(memory)
    const entry = index.entries[memory.id]
    if (!entry || entry.hash !== hash || !validVector(entry.vector, index.dimensions)) {
      missing.push({ memory, hash })
    }
  }
  const limit = Math.max(0, Math.trunc(Number(maxEmbeddings) || 0))
  const toEmbed = missing.slice(0, limit)
  let embedded = 0
  try {
    for (let offset = 0; offset < toEmbed.length; offset += EMBEDDING_BATCH_SIZE) {
      const batch = toEmbed.slice(offset, offset + EMBEDDING_BATCH_SIZE)
      const vectors = await requestEmbeddings(cfg, batch.map(item => memoryEmbeddingText(item.memory)), { fetchImpl, timeoutMs })
      const dimensions = vectors[0]?.length ?? 0
      if (index.dimensions !== dimensions) {
        // A different embedding model produced a new dimensionality: discard
        // stale vectors rather than mixing incompatible spaces.
        index.entries = {}
        index.dimensions = dimensions
      }
      for (let i = 0; i < batch.length; i += 1) {
        index.entries[batch[i].memory.id] = { hash: batch[i].hash, vector: vectors[i] }
      }
      embedded += batch.length
      changed = true
    }
  } finally {
    if (changed) {
      index.updatedAt = new Date().toISOString()
      try {
        writeEmbeddingIndex(store, workspaceId, index)
      } catch {
        // The vectors are still usable for this request; the next search can
        // try persisting them again.
      }
    }
  }
  return { index, embedded, missing: Math.max(0, missing.length - toEmbed.length) }
}

function dotProduct(a, b) {
  if (!validVector(a, b.length)) return 0
  let sum = 0
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i]
  return sum
}

function semanticSnippet(content) {
  const flat = String(content ?? '').replace(/\s+/g, ' ').trim()
  return flat.length > 260 ? `${flat.slice(0, 259)}…` : flat
}

/**
 * Hybrid search: keyword scores are normalized against the best keyword hit,
 * then combined with cosine similarity. If embeddings are disabled or fail,
 * the keyword results are returned unchanged with a diagnostic.
 */
export async function hybridSearch(store, workspaceId, query, {
  limit = 8,
  type,
  states = ['active', 'archived'],
  config = {},
  fetchImpl = globalThis.fetch,
  maxEmbeddings = MAX_EMBEDDINGS_PER_SEARCH,
} = {}) {
  const boundedLimit = Math.max(1, Math.min(25, Number(limit) || 8))
  const lexicalResult = result => ({
    ...result,
    matches: result.matches.slice(0, boundedLimit),
  })
  const lexical = store.searchMemories(workspaceId, query, { limit: 25, type, states })
  const cfg = resolveEmbeddingConfig(config)
  const status = embeddingConfigStatus(cfg)
  if (!status.enabled) {
    return { ...lexicalResult(lexical), semantic: { enabled: false, status: 'disabled', reason: status.reason } }
  }
  try {
    const queryVector = (await requestEmbeddings(cfg, [query], { fetchImpl }))[0]
    const allMemories = store.listAllMemories(workspaceId)
    const { index, embedded, missing } = await ensureEmbeddingIndex(store, workspaceId, cfg, allMemories, {
      fetchImpl,
      maxEmbeddings,
    })
    const wantedStates = Array.isArray(states) ? states : ['active', 'archived']
    const candidates = allMemories.filter(memory => (!type || memory.type === type) && wantedStates.includes(memory.state))
    const lexicalById = new Map(lexical.matches.map(match => [match.id, match]))
    const lexicalMax = Math.max(1, ...lexical.matches.map(match => match.score))
    const combined = []
    let indexed = 0
    for (const memory of candidates) {
      const entry = index.entries[memory.id]
      const lex = lexicalById.get(memory.id)
      if (!entry) {
        // Not embedded yet (for example the per-search embedding budget ran
        // out). Keep the keyword hit reachable instead of dropping it because
        // semantic ranking is unavailable for this entry.
        if (!lex) continue
        combined.push({
          id: memory.id,
          title: memory.title,
          description: memory.description,
          type: memory.type,
          tags: memory.tags,
          updatedAt: memory.updatedAt,
          pinned: memory.pinned,
          state: memory.state,
          score: Math.round(LEXICAL_WEIGHT * (lex.score / lexicalMax) * 10000) / 10000,
          match: 'keyword',
          snippet: lex.snippet,
        })
        continue
      }
      indexed += 1
      const cosine = Math.max(-1, Math.min(1, dotProduct(queryVector, entry.vector)))
      const semanticHit = cosine >= MIN_SEMANTIC_COSINE
      if (!lex && !semanticHit) continue
      const score = LEXICAL_WEIGHT * (lex ? lex.score / lexicalMax : 0) + SEMANTIC_WEIGHT * Math.max(0, cosine)
      combined.push({
        id: memory.id,
        title: memory.title,
        description: memory.description,
        type: memory.type,
        tags: memory.tags,
        updatedAt: memory.updatedAt,
        pinned: memory.pinned,
        state: memory.state,
        score: Math.round(score * 10000) / 10000,
        similarity: Math.round(cosine * 10000) / 10000,
        match: lex ? (semanticHit ? 'both' : 'keyword') : 'semantic',
        snippet: lex ? lex.snippet : semanticSnippet(memory.content),
      })
    }
    combined.sort((a, b) => b.score - a.score
      || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
      || a.id.localeCompare(b.id))
    return {
      query: lexical.query,
      total: combined.length,
      matches: combined.slice(0, boundedLimit),
      semantic: {
        enabled: true,
        status: 'ok',
        provider: cfg.provider,
        model: cfg.model,
        dimensions: index.dimensions,
        indexed,
        candidates: candidates.length,
        embeddedNow: embedded,
        pending: missing,
      },
    }
  } catch (error) {
    return {
      ...lexicalResult(lexical),
      semantic: {
        enabled: true,
        status: 'error',
        message: String(error?.message ?? error).slice(0, 300),
      },
    }
  }
}
