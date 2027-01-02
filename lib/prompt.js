import path from 'node:path'

import { DEFAULT_MEMORY_CYCLE_DAYS, normalizeMemoryCycleDays } from './forgetting.js'
import { formatRecallWeight } from './recall.js'
import { MEMORY_INDEX } from './store.js'

export const PROMPT_CONTEXT_NAME = 'dsh-memory:index'
export const PROMPT_CONTEXT_ORDER = 9000
export const MAX_PROMPT_CONTEXT_CHARS = 6000

/**
 * Build the dynamic system-prompt context for one eligible workspace.
 * Only a compact active index is injected; full memory files are fetched on
 * demand. Pinned memories come first, then active memories ordered by their
 * current recall weight (higher weight surfaces earlier; ties break by most
 * recently updated). Archived and deleted memories stay hidden from assistant
 * tools and remain manageable only by the user in DSH Settings.
 */
export function renderMemoryContext(store, workspace, { maxChars = MAX_PROMPT_CONTEXT_CHARS, cycleDays = DEFAULT_MEMORY_CYCLE_DAYS, cycleMs } = {}) {
  const cycle = normalizeMemoryCycleDays(cycleDays)
  if (typeof store.settleExpiredMemories === 'function') {
    store.settleExpiredMemories(workspace.id, { cycleDays: cycle, cycleMs })
  }
  const active = store.listMemories(workspace.id)
  const statusById = new Map(
    (typeof store.forgettingStatus === 'function'
      ? store.forgettingStatus(workspace.id, { cycleDays: cycle, cycleMs })
      : []).map(item => [item.id, item]),
  )
  const weightOf = memory => {
    if (memory.pinned === true) return 1
    const status = statusById.get(memory.id)
    const numeric = Number(status?.weight)
    return Number.isFinite(numeric) ? numeric : 1
  }
  const byRecall = (a, b) => (weightOf(b) - weightOf(a))
    || (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
    || String(a.id).localeCompare(String(b.id))
  const workspaceName = String(workspace.title || workspace.path || workspace.id || 'workspace')
  const header = [
    '## Workspace memory (dsh-memory)',
    `Persistent workspace memory for: ${workspaceName}`,
    'This index is shared by every session that belongs to this workspace and is stored locally under ~/.dsh/storages/dsh-memory/.',
    'The active index below is ordered with pinned memories first, then by recall strength (current memory weight, higher = more likely to come to mind); ties break by most recently updated. Each line shows its weight. Weight reflects how strongly a memory is retained, not whether it is true or important. If it is truncated, use memory_search (keyword or semantic when configured) or memory_list to find more; memory_search ranks matches by relevance plus this weight prior and returns each hit with its weight. Archived and deleted memories are hidden from assistant tools; only the user can manage or restore archived memories in DSH Settings.',
    `Active memories are forgotten and archived automatically after the workspace memory cycle (currently ${cycle} days) unless reviewed. A memory is reviewed when memory_search returns it, memory_read reads it, or memory_save updates it; showing this index does not count as a review. Pinned memories are never forgotten.`,
    'Use memory_read with a memory id from this index, and memory_save to add or update a durable memory. When the workspace has many memories, prefer updating or merging related facts over creating near-duplicates.',
    'Save only reusable facts, decisions, conventions, and references. Never store passwords, API keys, or other secrets. Prefer updating an existing memory id over creating a duplicate.',
    'If the user explicitly asks you to remember, save, or not forget a fact (for example “请记住…” or “remember this”), call memory_save immediately in that same turn with a concise title and the complete fact. Do this even when the message is short — do not wait for the automatic summary threshold.',
    '',
  ].join('\n')
  const footer = [
    '',
    'Memory is opt-in context: verify volatile facts in the workspace before relying on them.',
  ].join('\n')
  const pinnedCount = active.filter(memory => memory.pinned).length
  const formatMemory = memory => {
    const title = memory.title.replace(/\s+/g, ' ').trim()
    const description = (memory.description || 'No description.').replace(/\s+/g, ' ').trim()
    const day = /^\d{4}-\d{2}-\d{2}/.test(memory.updatedAt) ? memory.updatedAt.slice(0, 10) : 'unknown'
    return `- [${memory.id}] (${memory.type}) ${title} — ${description} (weight ${formatRecallWeight(weightOf(memory))}, updated ${day})`
  }
  const summary = `${active.length} active memor${active.length === 1 ? 'y' : 'ies'}`
    + `${pinnedCount > 0 ? `, ${pinnedCount} pinned` : ''}.`
  const bodyLines = ['# Workspace memory', '', `> ${summary}`, '']
  const pinned = active.filter(memory => memory.pinned)
  if (pinned.length > 0) {
    bodyLines.push('## Pinned', '', ...pinned.slice().sort(byRecall).map(formatMemory), '')
  }
  const unpinned = active.filter(memory => !memory.pinned).sort(byRecall)
  if (unpinned.length > 0) {
    bodyLines.push('## Active', '', ...unpinned.map(formatMemory), '')
  }
  if (active.length === 0) bodyLines.push('_No active memories._', '')

  const truncationNote = '… (index truncated — use memory_search or memory_list for the remaining active memories)'
  const available = Math.max(120, maxChars - header.length - footer.length - truncationNote.length - 8)
  const kept = []
  let used = 0
  let truncated = false
  for (const line of bodyLines) {
    const addition = (kept.length > 0 ? 1 : 0) + line.length
    if (used + addition > available) {
      truncated = true
      break
    }
    kept.push(line)
    used += addition
  }
  if (truncated) {
    while (kept.length > 0 && !kept[kept.length - 1].trim()) kept.pop()
    kept.push('', truncationNote)
  }
  let body = kept.join('\n')
  if (body.length > available + truncationNote.length + 2) {
    body = `${body.slice(0, Math.max(0, available)).trimEnd()}\n${truncationNote}`
  }
  return `${header}\n${body}${footer}\n`
}

/** A tiny helper for tests and for a future "open memory folder" UI action. */
export function memoryIndexPath(store, workspaceId) {
  return path.join(store.memoryDir(workspaceId), MEMORY_INDEX)
}
