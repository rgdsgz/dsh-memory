import { deriveDescription, MEMORY_TYPES } from './store.js'
import { DEFAULT_MEMORY_CYCLE_DAYS } from './forgetting.js'
import { clampTranscript, extractTranscript, hasExplicitRememberRequest, summarySkipReason } from './transcript.js'

export const MIN_TRANSCRIPT_CHARS = 120
export const MAX_SUMMARY_ITEMS = 8
export const MAX_TRANSCRIPT_CHARS = 24_000
export const MAX_PROMPT_MEMORY_CHARS = 12_000

const SUMMARY_SYSTEM_PROMPT = [
  'You maintain the local, workspace-scoped long-term memory for a DSH coding workspace.',
  'You receive the current MEMORY.md index, full copies of up to a few existing memory files, and a transcript of new conversation from this workspace.',
  'Extract only durable, reusable information: project facts, architecture decisions, conventions, preferences, workflows, and references. Ignore greetings, transient progress, and speculation.',
  'Archived and deleted memories are hidden from you and are not part of the active memory. Never recreate, restore, or infer them from the transcript. The assistant may have recited old facts from conversation history or from a memory tool result; such recitations are not fresh user statements and must never become new memories.',
  'Extract only information newly stated by the user or newly established by the work in this transcript. If the turn is just the user checking what the assistant remembers or what was previously agreed, return [].',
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
  '- When the workspace already has many memories, prefer refining an existing id or merging related facts instead of creating near-duplicates.',
  '- Active memories are forgotten and archived automatically at the end of the workspace memory cycle unless reviewed. Archived memories are not listed here and must not be restored through this summary; only revise an existing active id shown above.',
  '- Never store passwords, API keys, access tokens, or other secrets. Describe that a secret exists without reproducing its value.',
  '- Prefer a few high-signal memories over a long list. Merge related facts.',
  '- Return [] when the new transcript contains nothing worth remembering.',
].join('\n')

export function buildSummaryMessages(indexText, transcript, memories = [], {
  systemPrompt = SUMMARY_SYSTEM_PROMPT,
  transcriptHeading = 'NEW TRANSCRIPT',
} = {}) {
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
    `${transcriptHeading}:`,
    clampTranscript(transcript, MAX_TRANSCRIPT_CHARS),
  ].join('\n')
  return [
    { role: 'system', content: systemPrompt },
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

/**
 * Ask the current session's own DSH model selection for a summary. DSH owns
 * the provider credentials; this plugin never reads or forwards them.
 */
export async function requestSessionSummary({
  llm,
  selection,
  indexText,
  transcript,
  memories = [],
  timeoutMs = 30_000,
  systemPrompt,
  transcriptHeading,
  signal,
}) {
  if (!llm || typeof llm.prepareCall !== 'function') {
    throw new Error('the DSH LLM service is unavailable')
  }
  if (!selection?.provider || !selection?.model) {
    throw new Error('the current session has no model selection')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  if (typeof timer.unref === 'function') timer.unref()
  const abortFromCaller = () => controller.abort()
  if (signal?.aborted) controller.abort()
  else if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', abortFromCaller, { once: true })
  try {
    const prepared = await llm.prepareCall({
      provider: selection.provider,
      model: selection.model,
    }, controller.signal)
    if (!prepared || typeof prepared.stream !== 'function') {
      throw new Error('the DSH LLM provider did not prepare a stream')
    }
    const messages = buildSummaryMessages(indexText, transcript, memories, { systemPrompt, transcriptHeading })
    const system = messages.filter(message => message.role === 'system').map(message => message.content).join('\n')
    const userText = messages.filter(message => message.role === 'user').map(message => message.content).join('\n')
    const textBlocks = new Map()
    let fallbackText = ''
    let finish = null
    for await (const chunk of prepared.stream({
      ...(prepared.config ?? {}),
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: userText }] }],
      signal: controller.signal,
    })) {
      if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
        fallbackText += chunk.text
      } else if (chunk?.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') {
        textBlocks.set(chunk.index, chunk.block.text)
      } else if (chunk?.type === 'finish') {
        finish = chunk.reason ?? null
      }
    }
    if (finish?.kind === 'error' || finish?.kind === 'aborted') {
      const detail = finish.failure?.message || finish.failure?.code || finish.failure?.status
      throw new Error(`session model request ended with ${finish.kind}${detail ? `: ${detail}` : ''}`)
    }
    const blockText = [...textBlocks.entries()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, text]) => text)
      .join('')
    const text = blockText.trim() ? blockText : fallbackText
    if (!text.trim()) throw new Error('session model returned an empty response')
    return text
  } finally {
    clearTimeout(timer)
    if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', abortFromCaller)
  }
}

/**
 * Persist one model answer. Updating an existing id replaces that file; a
 * duplicate title without an id is folded by appending instead of losing the
 * old note. Returns counters and per-item failures.
 */
export function applySummaryItems(store, workspaceId, items, sessionId = '', { anchorMs } = {}) {
  let created = 0
  let updated = 0
  let skipped = 0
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
      if (item.id && !existing) {
        // The id may point to an archived or deleted memory. Never turn that
        // reference into a fresh active memory; only the settings page may
        // restore an archived tier entry.
        skipped += 1
        continue
      }
      if (existing) {
        store.updateMemory(workspaceId, existing.id, {
          title: item.title,
          description: item.description,
          type: item.type,
          tags: item.tags,
          content: item.content,
        }, { sessionId, anchorMs })
        updated += 1
        continue
      }
      try {
        store.createMemory(workspaceId, item, { sessionId, anchorMs })
        created += 1
      } catch (error) {
        if (error?.code !== 'DUPLICATE_TITLE' || typeof error.memoryId !== 'string') throw error
        const duplicate = store.readMemory(workspaceId, error.memoryId)
        if (!duplicate) {
          // An archived memory owns this title: it stays hidden, and the
          // automatic path must not revive it by merging into it.
          skipped += 1
          continue
        }
        const merged = duplicate.content.includes(item.content)
          ? duplicate.content
          : `${duplicate.content}\n\n${item.content}`
        store.updateMemory(workspaceId, duplicate.id, {
          description: item.description ?? duplicate.description,
          type: item.type,
          tags: [...new Set([...(duplicate.tags ?? []), ...(item.tags ?? [])])],
          content: merged,
        }, { sessionId, anchorMs })
        updated += 1
      }
    } catch (error) {
      errors.push(`item ${index + 1}: ${error?.message ?? String(error)}`)
    }
  }
  return { created, updated, skipped, errors }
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
  llm,
  modelSelection,
  cycleDays = DEFAULT_MEMORY_CYCLE_DAYS,
  cycleMs,
  timeoutMs = 30_000,
}) {
  const end = Number(session?.seq)
  if (!Number.isInteger(end) || end < 0) throw new Error('session seq is unavailable')
  if (typeof store.isSupplementSession === 'function' && store.isSupplementSession(session.id)) {
    return { status: 'supplement-session', cursor }
  }
  if (end <= cursor) return { status: 'up-to-date', cursor }
  // A workspace archived while a summary was queued or in flight must not
  // receive new memories, and its session cursor must not move past events
  // that were never summarized.
  const workspaceArchived = () => typeof store.isWorkspaceArchived === 'function' && store.isWorkspaceArchived(workspace.id)
  if (workspaceArchived()) return { status: 'archived', cursor }
  const events = await session.readEvents(cursor, end)
  if (workspaceArchived()) return { status: 'archived', cursor }
  const skipReason = summarySkipReason(events)
  if (skipReason) {
    // A memory lookup / manual save / recall question is not new knowledge.
    // Advance past it so a later normal turn does not resubmit the recitation.
    store.setSessionCursor(session.id, end)
    return { status: 'skipped', reason: skipReason, cursor: end }
  }
  const transcript = extractTranscript(events)
  // Short turns normally accumulate until the next turn clears the minimum.
  // A direct user request to remember something must not wait that long.
  if (transcript.length < MIN_TRANSCRIPT_CHARS && !hasExplicitRememberRequest(events)) {
    return { status: 'too-short', cursor, transcriptLength: transcript.length }
  }
  if (!modelSelection?.provider || !modelSelection?.model) {
    return { status: 'no-session-model', cursor }
  }
  if (typeof store.settleExpiredMemories === 'function') {
    store.settleExpiredMemories(workspace.id, { cycleDays, cycleMs })
  }
  const indexText = store.readIndex(workspace.id)
  const memories = store.listMemories(workspace.id)
  const answer = await requestSessionSummary({
    llm,
    selection: modelSelection,
    indexText,
    transcript,
    memories,
    timeoutMs,
  })
  if (workspaceArchived()) return { status: 'archived', cursor }
  const items = parseSummaryResponse(answer)
  if (items.length === 0) {
    store.setSessionCursor(session.id, end)
    return { status: 'empty', cursor: end, created: 0, updated: 0, skipped: 0 }
  }
  const applied = applySummaryItems(store, workspace.id, items, session.id)
  if (applied.errors.length > 0) {
    throw new Error(`could not save every summarized memory: ${applied.errors.join('; ')}`)
  }
  store.setSessionCursor(session.id, end)
  return { status: 'saved', cursor: end, ...applied, archived: [] }
}
