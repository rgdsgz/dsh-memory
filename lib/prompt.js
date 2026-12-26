import path from 'node:path'

import { MEMORY_INDEX } from './store.js'

export const PROMPT_CONTEXT_NAME = 'dsh-memory:index'
export const PROMPT_CONTEXT_ORDER = 9000
export const MAX_PROMPT_CONTEXT_CHARS = 6000

/**
 * Build the dynamic system-prompt context for one eligible workspace.
 * The MEMORY.md index is the only injected artifact; full memory files are
 * fetched on demand through memory_search/memory_read.
 */
export function renderMemoryContext(store, workspace, { maxChars = MAX_PROMPT_CONTEXT_CHARS } = {}) {
  const index = store.readIndex(workspace.id).trim()
  const workspaceName = String(workspace.title || workspace.path || workspace.id || 'workspace')
  const header = [
    '## Workspace memory (dsh-memory)',
    `Persistent workspace memory for: ${workspaceName}`,
    'This index is shared by every session that belongs to this workspace and is stored locally under ~/.dsh/storages/dsh-memory/.',
    'Use memory_search for full-text search, memory_read with a memory id from this index, memory_list for all entries, and memory_save to add or update a durable memory.',
    'Save only reusable facts, decisions, conventions, and references. Never store passwords, API keys, or other secrets. Prefer updating an existing memory id over creating a duplicate.',
    'If the user explicitly asks you to remember, save, or not forget a fact (for example “请记住…” or “remember this”), call memory_save immediately in that same turn with a concise title and the complete fact. Do this even when the message is short — do not wait for the automatic summary threshold.',
    '',
  ].join('\n')
  const footer = [
    '',
    'Memory is opt-in context: verify volatile facts in the workspace before relying on them.',
  ].join('\n')
  const available = Math.max(200, maxChars - header.length - footer.length)
  let body = index
  if (body.length > available) {
    body = `${body.slice(0, available).trimEnd()}\n… (index truncated — use memory_search or memory_list for the rest)`
  }
  return `${header}\n${body}${footer}\n`
}

/** A tiny helper for tests and for a future "open memory folder" UI action. */
export function memoryIndexPath(store, workspaceId) {
  return path.join(store.memoryDir(workspaceId), MEMORY_INDEX)
}
