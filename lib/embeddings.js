import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { writeFileAtomic } from './store.js'
import {
  DEFAULT_MEMORY_CYCLE_DAYS,
  FORGETTING_RESIDUAL,
  normalizeMemoryCycleDays,
  resolveMemoryCycleMs,
} from './forgetting.js'
import {
  clampRecallWeight,
  normalizeRecallWeighting,
  recallActivation,
  roundRecallScore,
  selectRecallMatches,
} from './recall.js'
import {
  requestSessionRelevance,
  selectSessionSemanticCandidates,
} from './session-semantic.js'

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
  const rawEnabled = config?.semanticSearchEnabled ?? config?.semanticEnabled
  const semanticEnabled = rawEnabled === true
  const rawMode = config?.semanticSearchMode ?? config?.mode
  const mode = rawMode === 'custom-api' ? 'custom-api' : 'session-model'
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
    semanticEnabled,
    mode,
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
  // This helper describes endpoint readiness only. Whether semantic search is
  // enabled, and which mode it uses, is decided by semanticConfigStatus and
  // hybridSearch.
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

/**
 * Describe the user-facing semantic-search state for the settings page. The
 * custom-API mode is available to the settings-page search box; the
 * session-model mode is only meaningful inside a session that has a selected
 * model, so the settings page keeps using local keyword search there.
 */
export function semanticConfigStatus(config = {}) {
  const resolved = resolveEmbeddingConfig(config)
  if (!resolved.semanticEnabled) {
    return {
      enabled: false,
      mode: resolved.mode,
      configured: false,
      status: 'disabled',
      provider: resolved.mode === 'custom-api' ? resolved.provider : 'session-model',
      model: resolved.mode === 'custom-api' ? resolved.model : '',
      reason: 'semantic search is disabled',
      searchAvailable: false,
    }
  }
  if (resolved.mode === 'session-model') {
    return {
      enabled: true,
      mode: 'session-model',
      configured: true,
      status: 'session-model',
      provider: 'session-model',
      model: '',
      reason: '',
      searchAvailable: false,
    }
  }
  const embeddingStatus = embeddingConfigStatus(resolved)
  return {
    enabled: true,
    mode: 'custom-api',
    configured: embeddingStatus.enabled,
    status: embeddingStatus.enabled ? 'ready' : 'incomplete',
    provider: resolved.provider,
    model: resolved.model,
    reason: embeddingStatus.reason,
    searchAvailable: embeddingStatus.enabled,
  }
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

function sessionModelFailure(weightedLexical, selection, error) {
  return {
    ...weightedLexical,
    semantic: {
      enabled: true,
      status: 'error',
      mode: 'session-model',
      ...(selection?.provider ? { provider: selection.provider } : {}),
      ...(selection?.model ? { model: selection.model } : {}),
      message: String(error?.message ?? error).slice(0, 300),
    },
  }
}

async function sessionModelHybridSearch({
  store,
  workspaceId,
  query,
  lexical,
  weightedLexical,
  boundedLimit,
  cfg,
  type,
  states,
  llm,
  sessionModel,
  cycleDays,
  cycleMs,
  weighting,
}) {
  const selection = sessionModel
  if (!selection?.provider || !selection?.model) {
    return sessionModelFailure(
      weightedLexical,
      selection,
      new Error('semantic search requires a selected model in this session'),
    )
  }
  try {
    const wantedStates = Array.isArray(states) ? states : ['active', 'archived']
    const allMemories = store.listAllMemories(workspaceId)
    const memories = allMemories.filter(memory => (
      (!type || memory.type === type) && wantedStates.includes(memory.state)
    ))
    const weightById = new Map(
      (typeof store.forgettingStatus === 'function'
        ? store.forgettingStatus(workspaceId, { cycleDays, cycleMs })
        : []).map(item => [item.id, item.weight]),
    )
    const { candidates } = selectSessionSemanticCandidates(memories, lexical.matches, { weights: weightById })
    if (candidates.length === 0) {
      return {
        ...weightedLexical,
        semantic: {
          enabled: true,
          status: 'ok',
          mode: 'session-model',
          provider: selection.provider,
          model: selection.model,
          candidates: 0,
          scored: 0,
        },
      }
    }
    const ranked = await requestSessionRelevance({
      llm,
      selection,
      query,
      candidates,
      timeoutMs: cfg.timeoutMs,
    })
    const semanticById = new Map(ranked.matches.map(match => [match.id, match.score]))
    const memoryById = new Map(memories.map(memory => [memory.id, memory]))
    const lexicalById = new Map(lexical.matches.map(match => [match.id, match]))
    const ids = new Set([...semanticById.keys(), ...lexicalById.keys()])
    const combined = []
    for (const id of ids) {
      const memory = memoryById.get(id)
      if (!memory) continue
      const lex = lexicalById.get(id)
      const semanticScore = semanticById.get(id)
      const semanticHit = typeof semanticScore === 'number'
      const relevance = LEXICAL_WEIGHT * (lex ? lex.relevance : 0)
        + SEMANTIC_WEIGHT * (semanticHit ? Math.max(0, semanticScore) : 0)
      const weight = clampRecallWeight(
        weightById.has(id)
          ? weightById.get(id)
          : (lex ? lex.weight : (memory.pinned === true ? 1 : FORGETTING_RESIDUAL)),
      )
      const row = {
        id: memory.id,
        title: memory.title,
        description: memory.description,
        type: memory.type,
        tags: memory.tags,
        updatedAt: memory.updatedAt,
        pinned: memory.pinned,
        state: memory.state,
        relevance: roundRecallScore(relevance),
        weight: roundRecallScore(weight),
        score: roundRecallScore(recallActivation(relevance, weight, weighting)),
        match: lex ? (semanticHit ? 'both' : 'keyword') : 'semantic',
        snippet: lex ? lex.snippet : semanticSnippet(memory.content),
      }
      if (semanticHit) row.similarity = Math.round(semanticScore * 10000) / 10000
      combined.push(row)
    }
    return {
      query: lexical.query,
      total: combined.length,
      matches: selectRecallMatches(combined, boundedLimit),
      semantic: {
        enabled: true,
        status: 'ok',
        mode: 'session-model',
        provider: selection.provider,
        model: selection.model,
        candidates: ranked.candidates,
        scored: ranked.matches.length,
      },
    }
  } catch (error) {
    return sessionModelFailure(weightedLexical, selection, error)
  }
}

/**
 * Hybrid search: keyword scores are normalized against the best keyword hit,
 * then combined with semantic relevance. When semantic search is enabled, the
 * session-model mode calls the current session's DSH model (picked fresh on
 * every search), while custom-api mode uses the configured embeddings
 * endpoint. Disabled or failed semantic search falls back to keyword results.
 */
export async function hybridSearch(store, workspaceId, query, {
  limit = 8,
  type,
  states = ['active', 'archived'],
  config = {},
  fetchImpl = globalThis.fetch,
  maxEmbeddings = MAX_EMBEDDINGS_PER_SEARCH,
  llm,
  sessionModel,
  recallWeighting,
} = {}) {
  const boundedLimit = Math.max(1, Math.min(25, Number(limit) || 8))
  const cycleDays = normalizeMemoryCycleDays(config?.memoryCycleDays ?? DEFAULT_MEMORY_CYCLE_DAYS)
  const cycleMs = resolveMemoryCycleMs(config)
  const weighting = normalizeRecallWeighting(
    recallWeighting === undefined ? config?.recallWeighting : recallWeighting,
  )
  // The lexical pool is gathered by pure relevance; the recall weight is
  // applied after fusion so every semantic path uses the same activation.
  const lexical = store.searchMemories(workspaceId, query, {
    limit: 25,
    type,
    states,
    cycleDays,
    cycleMs,
    recallWeighting: 0,
  })
  const weightedLexical = {
    ...lexical,
    matches: selectRecallMatches(
      lexical.matches.map(row => ({
        ...row,
        score: roundRecallScore(recallActivation(row.relevance, row.weight, weighting)),
      })),
      boundedLimit,
    ),
  }
  const cfg = resolveEmbeddingConfig(config)
  if (!cfg.semanticEnabled) {
    return {
      ...weightedLexical,
      semantic: { enabled: false, status: 'disabled', mode: cfg.mode, reason: 'semantic search is disabled' },
    }
  }
  if (cfg.mode === 'session-model') {
    return sessionModelHybridSearch({
      store,
      workspaceId,
      query,
      lexical,
      weightedLexical,
      boundedLimit,
      cfg,
      type,
      states,
      llm,
      sessionModel,
      cycleDays,
      cycleMs,
      weighting,
    })
  }
  const status = embeddingConfigStatus(cfg)
  if (!status.enabled) {
    return {
      ...weightedLexical,
      semantic: { enabled: false, status: 'disabled', mode: 'custom-api', reason: status.reason },
    }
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
    const weightById = new Map(
      (typeof store.forgettingStatus === 'function'
        ? store.forgettingStatus(workspaceId, { cycleDays, cycleMs })
        : []).map(item => [item.id, item.weight]),
    )
    const lexicalById = new Map(lexical.matches.map(match => [match.id, match]))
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
        const relevance = LEXICAL_WEIGHT * lex.relevance
        const weight = clampRecallWeight(
          weightById.has(memory.id)
            ? weightById.get(memory.id)
            : (lex.weight ?? (memory.pinned === true ? 1 : FORGETTING_RESIDUAL)),
        )
        combined.push({
          id: memory.id,
          title: memory.title,
          description: memory.description,
          type: memory.type,
          tags: memory.tags,
          updatedAt: memory.updatedAt,
          pinned: memory.pinned,
          state: memory.state,
          relevance: roundRecallScore(relevance),
          weight: roundRecallScore(weight),
          score: roundRecallScore(recallActivation(relevance, weight, weighting)),
          match: 'keyword',
          snippet: lex.snippet,
        })
        continue
      }
      indexed += 1
      const cosine = Math.max(-1, Math.min(1, dotProduct(queryVector, entry.vector)))
      const semanticHit = cosine >= MIN_SEMANTIC_COSINE
      if (!lex && !semanticHit) continue
      const relevance = LEXICAL_WEIGHT * (lex ? lex.relevance : 0) + SEMANTIC_WEIGHT * Math.max(0, cosine)
      const weight = clampRecallWeight(
        weightById.has(memory.id)
          ? weightById.get(memory.id)
          : (lex ? lex.weight : (memory.pinned === true ? 1 : FORGETTING_RESIDUAL)),
      )
      combined.push({
        id: memory.id,
        title: memory.title,
        description: memory.description,
        type: memory.type,
        tags: memory.tags,
        updatedAt: memory.updatedAt,
        pinned: memory.pinned,
        state: memory.state,
        relevance: roundRecallScore(relevance),
        weight: roundRecallScore(weight),
        score: roundRecallScore(recallActivation(relevance, weight, weighting)),
        similarity: Math.round(cosine * 10000) / 10000,
        match: lex ? (semanticHit ? 'both' : 'keyword') : 'semantic',
        snippet: lex ? lex.snippet : semanticSnippet(memory.content),
      })
    }
    return {
      query: lexical.query,
      total: combined.length,
      matches: selectRecallMatches(combined, boundedLimit),
      semantic: {
        enabled: true,
        status: 'ok',
        mode: 'custom-api',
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
      ...weightedLexical,
      semantic: {
        enabled: true,
        status: 'error',
        mode: 'custom-api',
        message: String(error?.message ?? error).slice(0, 300),
      },
    }
  }
}
