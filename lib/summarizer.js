import { deriveDescription, MEMORY_TYPES } from './store.js'
import { clampTranscript, extractTranscript } from './transcript.js'

export const MIN_TRANSCRIPT_CHARS = 120
export const MAX_SUMMARY_ITEMS = 8
export const MAX_TRANSCRIPT_CHARS = 24_000
export const MAX_PROMPT_MEMORY_CHARS = 12_000

const SUMMARY_SYSTEM_PROMPT = [
  'You maintain the local, workspace-scoped long-term memory for a DSH coding workspace.',
  'You receive the current MEMORY.md index, full copies of up to a few existing memory files, and a transcript of new conversation from this workspace.',
  'Extract only durable, reusable information: project facts, architecture decisions, conventions, preferences, workflows, and references. Ignore greetings, transient progress, and speculation.',
  'Return ONLY a JSON array (no markdown fence, no commentary). Each element must be an object with:',
  '  "title": a short descriptive title,',
  '  "description": one sentence describing what the memory is for,',
  '  "type": one of "project", "reference", "feedback",',
  '  "content": the complete Markdown memory note,',
  '  "tags": an array of short lowercase keywords,',
  '  "id": optional; include the id from an existing memory only when replacing or refining it.',
  'Rules:',
  '- If you include an existing id, "content" must be the complete revised note, preserving any old facts that still apply.',
  '- Omit "id" for a new memory. Do not invent ids.',
  '- Never store passwords, API keys, access tokens, or other secrets. Describe that a secret exists without reproducing its value.',
  '- Prefer a few high-signal memories over a long list. Merge related facts.',
  '- Return [] when the new transcript contains nothing worth remembering.',
].join('\n')

export function buildSummaryMessages(indexText, transcript, memories = []) {
  const existing = []
  let remaining = MAX_PROMPT_MEMORY_CHARS
  for (const memory of memories) {
    if (!memory || typeof memory.id !== 'string') continue
    const rawContent = String(memory.content ?? '')
    const content = rawContent.length > 3000 ? `${rawContent.slice(0, 3000)}\n… (truncated)` : rawContent
    const block = [
      `### id: ${memory.id}`,
      `title: ${memory.title}`,
      `type: ${memory.type}`,
      `tags: ${JSON.stringify(memory.tags ?? [])}`,
      `description: ${memory.description ?? ''}`,
      '',
      content,
    ].join('\n')
    if (block.length > remaining) break
    remaining -= block.length
    existing.push(block)
  }
  const user = [
    'CURRENT MEMORY INDEX:',
    indexText.trim() || '(empty)',
    '',
    'FULL EXISTING MEMORIES (use an id only when revising one; include its complete new content):',
    existing.join('\n\n') || '(none)',
    '',
    'NEW TRANSCRIPT:',
    clampTranscript(transcript, MAX_TRANSCRIPT_CHARS),
  ].join('\n')
  return [
    { role: 'system', content: SUMMARY_SYSTEM_PROMPT },
    { role: 'user', content: user },
  ]
}

/**
 * Parse the model answer without trusting it. Fenced JSON and simple
 * surrounding prose are tolerated; malformed arrays are rejected so the
 * session cursor never advances on garbage.
 */
export function parseSummaryResponse(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('summary response was empty')
  let body = text.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(body)
  if (fenced) body = fenced[1].trim()

  let parsed
  try {
    parsed = JSON.parse(body)
  } catch {
    const start = body.indexOf('[')
    const end = body.lastIndexOf(']')
    if (start === -1 || end < start) throw new Error('summary response did not contain a JSON array')
    parsed = JSON.parse(body.slice(start, end + 1))
  }
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.memories)) parsed = parsed.memories
  if (!Array.isArray(parsed)) throw new Error('summary response was not a JSON array')

  const items = []
  for (const raw of parsed) {
    if (!raw || typeof raw !== 'object') continue
    if (typeof raw.title !== 'string' || !raw.title.trim()) continue
    if (typeof raw.content !== 'string' || !raw.content.trim()) continue
    const item = {
      title: raw.title.trim(),
      content: raw.content.trim(),
      type: MEMORY_TYPES.includes(raw.type) ? raw.type : 'project',
    }
    if (typeof raw.description === 'string' && raw.description.trim()) item.description = raw.description.trim()
    else item.description = deriveDescription(item.content)
    if (Array.isArray(raw.tags)) {
      item.tags = [...new Set(raw.tags
        .filter(tag => typeof tag === 'string')
        .map(tag => tag.trim().toLowerCase())
        .filter(Boolean))].slice(0, 16)
    } else {
      item.tags = []
    }
    if (typeof raw.id === 'string' && raw.id.trim()) item.id = raw.id.trim()
    items.push(item)
    if (items.length >= MAX_SUMMARY_ITEMS) break
  }
  return items
}

export function buildChatCompletionsUrl(baseUrl) {
  const trimmed = String(baseUrl ?? '').trim().replace(/\/+$/g, '')
  if (!trimmed) throw new Error('memory model base URL is not configured')
  let url
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error(`memory model base URL is invalid: ${trimmed}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('memory model base URL must use http or https')
  }
  return /\/chat\/completions$/i.test(trimmed) ? trimmed : `${trimmed}/chat/completions`
}

function responseText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part === 'string' ? part : part?.text ?? ''))
      .join('')
  }
  return ''
}

export async function requestSummary({
  baseUrl,
  model,
  apiKey,
  indexText,
  transcript,
  memories = [],
  fetchImpl = globalThis.fetch,
  timeoutMs = 30_000,
}) {
  if (!apiKey) throw new Error('no memory model API key is configured')
  if (!model) throw new Error('memory model name is not configured')
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available in this runtime')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (typeof timer.unref === 'function') timer.unref()
  try {
    const response = await fetchImpl(buildChatCompletionsUrl(baseUrl), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: buildSummaryMessages(indexText, transcript, memories),
        temperature: 0.2,
        stream: false,
      }),
      signal: controller.signal,
    })
    if (!response?.ok) {
      let detail = ''
      try {
        detail = await response.text()
      } catch {
        // The status is still useful when the body cannot be read.
      }
      const suffix = detail ? `: ${detail.slice(0, 500)}` : ''
      throw new Error(`memory model request failed with HTTP ${response?.status ?? 'unknown'}${suffix}`)
    }
    const payload = await response.json()
    const text = responseText(payload?.choices?.[0]?.message?.content)
    if (!text.trim()) throw new Error('memory model returned an empty response')
    return text
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Persist one model answer. Updating an existing id replaces that file; a
 * duplicate title without an id is folded by appending instead of losing the
 * old note. Returns counters and per-item failures.
 */
export function applySummaryItems(store, workspaceId, items, sessionId = '') {
  let created = 0
  let updated = 0
  const errors = []
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    try {
      let existing = null
      if (item.id) {
        try {
          existing = store.readMemory(workspaceId, item.id)
        } catch {
          existing = null
        }
      }
      if (existing) {
        store.updateMemory(workspaceId, existing.id, {
          title: item.title,
          description: item.description,
          type: item.type,
          tags: item.tags,
          content: item.content,
        }, { sessionId })
        updated += 1
        continue
      }
      try {
        store.createMemory(workspaceId, item, { sessionId })
        created += 1
      } catch (error) {
        if (error?.code !== 'DUPLICATE_TITLE' || typeof error.memoryId !== 'string') throw error
        const duplicate = store.readMemory(workspaceId, error.memoryId)
        if (!duplicate) throw error
        const merged = duplicate.content.includes(item.content)
          ? duplicate.content
          : `${duplicate.content}\n\n${item.content}`
        store.updateMemory(workspaceId, duplicate.id, {
          description: item.description ?? duplicate.description,
          type: item.type,
          tags: [...new Set([...(duplicate.tags ?? []), ...(item.tags ?? [])])],
          content: merged,
        }, { sessionId })
        updated += 1
      }
    } catch (error) {
      errors.push(`item ${index + 1}: ${error?.message ?? String(error)}`)
    }
  }
  return { created, updated, errors }
}

/**
 * Summarize all events after `cursor` for an eligible session and advance the
 * persisted cursor only after every memory was written.
 */
export async function summarizeSession({
  store,
  workspace,
  session,
  cursor = 0,
  apiKey,
  baseUrl,
  model,
  fetchImpl = globalThis.fetch,
  timeoutMs = 30_000,
}) {
  const end = Number(session?.seq)
  if (!Number.isInteger(end) || end < 0) throw new Error('session seq is unavailable')
  if (end <= cursor) return { status: 'up-to-date', cursor }
  const events = await session.readEvents(cursor, end)
  const transcript = extractTranscript(events)
  if (transcript.length < MIN_TRANSCRIPT_CHARS) {
    return { status: 'too-short', cursor, transcriptLength: transcript.length }
  }
  if (!apiKey) return { status: 'no-api-key', cursor }
  const indexText = store.readIndex(workspace.id)
  const memories = store.listMemories(workspace.id)
  const answer = await requestSummary({
    baseUrl,
    model,
    apiKey,
    indexText,
    transcript,
    memories,
    fetchImpl,
    timeoutMs,
  })
  const items = parseSummaryResponse(answer)
  if (items.length === 0) {
    store.setSessionCursor(session.id, end)
    return { status: 'empty', cursor: end, created: 0, updated: 0 }
  }
  const applied = applySummaryItems(store, workspace.id, items, session.id)
  if (applied.errors.length > 0) {
    throw new Error(`could not save every summarized memory: ${applied.errors.join('; ')}`)
  }
  store.setSessionCursor(session.id, end)
  return { status: 'saved', cursor: end, ...applied }
}
