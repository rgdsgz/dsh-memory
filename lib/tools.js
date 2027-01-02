import { eligibilityMessage, resolveEligibleWorkspace } from './context.js'
import { hybridSearch } from './embeddings.js'
import { resolveMemoryCycleMs } from './forgetting.js'
import { formatRecallWeight } from './recall.js'
import { currentModelSelection } from './session-semantic.js'
import { MEMORY_STATES, MEMORY_TYPES } from './store.js'

const textBlock = text => [{ type: 'text', text }]

const MEMORY_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    type: { type: 'string', enum: MEMORY_TYPES },
    tags: { type: 'array', items: { type: 'string' } },
    updatedAt: { type: 'string' },
    pinned: { type: 'boolean' },
    state: { type: 'string', enum: MEMORY_STATES },
    weight: { type: 'number' },
  },
  required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt', 'pinned', 'state', 'weight'],
  additionalProperties: false,
}

function summaryFields(memory, weight) {
  const result = {
    id: memory.id,
    title: memory.title,
    description: memory.description,
    type: memory.type,
    tags: memory.tags ?? [],
    updatedAt: memory.updatedAt,
    pinned: memory.pinned === true,
    state: memory.state ?? 'active',
  }
  if (weight !== undefined) result.weight = weight
  return result
}

function memoryWeight(store, workspaceId, id, config) {
  if (typeof store.forgettingStatus !== 'function') return 1
  const status = store.forgettingStatus(workspaceId, {
    cycleDays: config.memoryCycleDays,
    cycleMs: resolveMemoryCycleMs(config),
  }).find(item => item.id === id)
  return status ? status.weight : 1
}

function asArgs(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    throw new Error('arguments must be an object')
  }
  return args
}

function requiredText(args, name) {
  const value = args[name]
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be a non-empty string`)
  return value.trim()
}

function optionalText(args, name) {
  const value = args[name]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  return value.trim()
}

function clampLimit(value, fallback, max) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.min(max, Math.max(1, Math.trunc(numeric)))
}

function optionalType(args) {
  const value = args.type
  if (value === undefined || value === null || value === '') return undefined
  if (!MEMORY_TYPES.includes(value)) {
    throw new Error(`type must be one of ${MEMORY_TYPES.join(', ')}`)
  }
  return value
}

function optionalTags(args) {
  const value = args.tags
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.some(tag => typeof tag !== 'string')) {
    throw new Error('tags must be an array of strings')
  }
  return value
}

function optionalBoolean(args, name) {
  const value = args[name]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'boolean') throw new Error(`${name} must be a boolean`)
  return value
}

/**
 * Build the four tools with the same closure so every call resolves the
 * Session's workspace and installation gate in exactly one place.
 */
export function createMemoryTools({ store, workspaceRegistry, getConfig = () => ({}), fetchImpl = globalThis.fetch, llm }) {
  const resolve = exec => {
    const session = exec?.agent?.session
    const result = resolveEligibleWorkspace(workspaceRegistry, store, session)
    if (!result.ok) throw new Error(eligibilityMessage(result.reason))
    return { workspace: result.workspace, session }
  }
  const settle = (workspaceId, config) => {
    if (typeof store.settleExpiredMemories === 'function') {
      store.settleExpiredMemories(workspaceId, {
        cycleDays: config.memoryCycleDays,
        cycleMs: resolveMemoryCycleMs(config),
      })
    }
  }
  const recallWeights = (workspaceId, config) => {
    if (typeof store.forgettingStatus !== 'function') return new Map()
    return new Map(
      store.forgettingStatus(workspaceId, {
        cycleDays: config.memoryCycleDays,
        cycleMs: resolveMemoryCycleMs(config),
      }).map(item => [item.id, item.weight]),
    )
  }

  return [
    {
      name: 'memory_search',
      description: 'Search this DSH workspace\'s active local long-term memory by keywords, plus optional semantic similarity when semantic search is enabled in settings. Semantic search is off by default; when enabled it uses the current session model (re-read on every search, so switching models applies immediately) or a configured custom embeddings API. Archived and deleted memories are not returned. Use this first when you need prior decisions, preferences, conventions, or project facts. Results are ranked by recall activation: relevance to the query plus a prior from each memory\'s current weight (higher weight = stronger, more easily recalled; pinned memories stay at full weight). Weight reflects memory strength, not truth or importance. Each hit includes its weight and relevance; use memory_read to see a full note. Each returned hit counts as a review of that active memory and moves it back along its forgetting curve.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What to search for. Chinese text and English words are both supported.' },
          limit: { type: 'number', description: 'Maximum number of matches to return (1–25, default 8).' },
          type: { type: 'string', enum: MEMORY_TYPES, description: 'Optional filter: project, reference, or feedback.' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            total: { type: 'number' },
            semantic: {
              type: 'object',
              properties: {
                enabled: { type: 'boolean' },
                status: { type: 'string' },
                mode: { type: 'string', enum: ['session-model', 'custom-api'] },
                reason: { type: 'string' },
                message: { type: 'string' },
                provider: { type: 'string' },
                model: { type: 'string' },
                dimensions: { type: 'number' },
                indexed: { type: 'number' },
                candidates: { type: 'number' },
                scored: { type: 'number' },
                embeddedNow: { type: 'number' },
                pending: { type: 'number' },
              },
              additionalProperties: false,
            },
            matches: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ...MEMORY_SUMMARY_SCHEMA.properties,
                  score: { type: 'number' },
                  relevance: { type: 'number' },
                  snippet: { type: 'string' },
                  match: { type: 'string', enum: ['keyword', 'semantic', 'both'] },
                  similarity: { type: 'number' },
                },
                required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt', 'pinned', 'state', 'weight', 'score', 'relevance', 'snippet'],
                additionalProperties: false,
              },
            },
          },
          required: ['query', 'total', 'matches'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          const lines = [`${value.total} memory match(es) for "${value.query}".`]
          for (const match of value.matches) {
            const flags = [match.type, match.pinned ? 'pinned' : null, `weight ${formatRecallWeight(match.weight)}`, match.match]
              .filter(Boolean)
              .join(', ')
            lines.push('', `- [${match.id}] (${flags}) ${match.title}`, `  ${match.description}`, `  ${match.snippet}`)
          }
          if (value.semantic?.status === 'error') {
            lines.push('', `Semantic search was unavailable; showing keyword results. ${value.semantic.message ?? ''}`.trim())
          }
          if (value.total > 0) lines.push('', 'Use memory_read with an id to read the full memory.')
          return textBlock(lines.join('\n'))
        },
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const query = requiredText(args, 'query')
        const limit = clampLimit(args.limit, 8, 25)
        const type = optionalType(args)
        const { workspace } = resolve(exec)
        const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
        settle(workspace.id, config)
        // Read the model on every tool call. The next search after a model
        // switch in the session uses the new selection immediately.
        const sessionModel = currentModelSelection(exec?.agent)
        const result = await hybridSearch(store, workspace.id, query, {
          limit,
          type,
          // Assistant tools never see archived memories. The settings UI
          // calls hybridSearch directly with its own all-tier defaults.
          states: ['active'],
          config,
          fetchImpl,
          llm,
          sessionModel,
        })
        if (typeof store.markReviewed === 'function') {
          for (const match of result.matches) {
            if (match.state !== 'active') continue
            store.markReviewed(workspace.id, match.id, {
              cycleDays: config.memoryCycleDays,
              cycleMs: resolveMemoryCycleMs(config),
              reviewBackFraction: config.reviewBackFraction,
            })
          }
        }
        return result
      },
    },
    {
      name: 'memory_read',
      description: 'Read one full active memory note from this DSH workspace\'s local long-term memory by its id (ids come from memory_search or memory_list). A successful read counts as a review and moves the memory back along its forgetting curve. Archived memories cannot be read by assistant tools; the user can restore them in DSH Settings.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Memory id, for example "project-layout-a1b2c3d4".' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            type: { type: 'string', enum: MEMORY_TYPES },
            tags: { type: 'array', items: { type: 'string' } },
            content: { type: 'string' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
            pinned: { type: 'boolean' },
            state: { type: 'string', enum: MEMORY_STATES },
            weight: { type: 'number' },
          },
          required: ['id', 'title', 'description', 'type', 'tags', 'content', 'createdAt', 'updatedAt', 'pinned', 'state', 'weight'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          const header = [
            `# ${value.title}`,
            `id: ${value.id} · type: ${value.type} · state: ${value.state}${value.pinned ? ' · pinned' : ''} · weight: ${formatRecallWeight(value.weight)} · updated: ${value.updatedAt}`,
            `description: ${value.description}`,
            `tags: ${value.tags.join(', ') || '(none)'}`,
            '',
          ]
          return textBlock(`${header.join('\n')}${value.content}`)
        },
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const id = requiredText(args, 'id')
        const { workspace } = resolve(exec)
        const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
        settle(workspace.id, config)
        const weight = memoryWeight(store, workspace.id, id, config)
        const memory = store.readMemory(workspace.id, id)
        if (!memory) {
          let archived = null
          try {
            archived = store.readMemoryAny(workspace.id, id)
          } catch {
            archived = null
          }
          if (archived?.state === 'archived') {
            throw new Error(`Memory "${id}" is archived and cannot be read by assistant tools. The user must restore it in DSH Settings first.`)
          }
          throw new Error(`Memory "${id}" was not found in this workspace.`)
        }
        if (typeof store.markReviewed === 'function') {
          store.markReviewed(workspace.id, memory.id, {
            cycleDays: config.memoryCycleDays,
            cycleMs: resolveMemoryCycleMs(config),
            reviewBackFraction: config.reviewBackFraction,
          })
        }
        return {
          id: memory.id,
          title: memory.title,
          description: memory.description,
          type: memory.type,
          tags: memory.tags ?? [],
          content: memory.content,
          createdAt: memory.createdAt,
          updatedAt: memory.updatedAt,
          pinned: memory.pinned === true,
          state: memory.state,
          weight,
        }
      },
    },
    {
      name: 'memory_list',
      description: 'List active memory titles in this DSH workspace\'s local long-term memory, strongest recall weight first (ties by most recently updated). Each item includes its current weight. Archived and deleted memories are not listed and cannot be requested with a state option. Use it when a search does not find what you need, and prefer updating or merging existing active memories over creating duplicates.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Maximum number of memories to list (1–50, default 20).' },
          offset: { type: 'number', description: 'Number of memories to skip (default 0).' },
          type: { type: 'string', enum: MEMORY_TYPES, description: 'Optional filter: project, reference, or feedback.' },
        },
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            total: { type: 'number' },
            memories: {
              type: 'array',
              items: MEMORY_SUMMARY_SCHEMA,
            },
          },
          required: ['total', 'memories'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          if (value.total === 0) return textBlock('This workspace has no saved memories yet.')
          const lines = [`${value.total} memory title(s) (showing ${value.memories.length}):`]
          for (const memory of value.memories) {
            const flags = [memory.type, memory.pinned ? 'pinned' : null, `weight ${formatRecallWeight(memory.weight)}`]
              .filter(Boolean)
              .join(', ')
            lines.push(`- [${memory.id}] (${flags}) ${memory.title}`)
          }
          return textBlock(lines.join('\n'))
        },
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const limit = clampLimit(args.limit, 20, 50)
        const rawOffset = Number(args.offset)
        const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.trunc(rawOffset)) : 0
        const type = optionalType(args)
        if (args.state !== undefined && args.state !== null && args.state !== '' && args.state !== 'active') {
          throw new Error('Archived memories are only available in DSH Settings; memory_list returns active memories only.')
        }
        const { workspace } = resolve(exec)
        const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
        settle(workspace.id, config)
        const weights = recallWeights(workspace.id, config)
        const all = store.listMemories(workspace.id)
          .filter(memory => !type || memory.type === type)
          .map(memory => ({ memory, weight: memory.pinned === true ? 1 : (weights.get(memory.id) ?? 1) }))
          .sort((a, b) => (b.weight - a.weight)
            || ((Date.parse(b.memory.updatedAt) || 0) - (Date.parse(a.memory.updatedAt) || 0))
            || String(a.memory.id).localeCompare(String(b.memory.id)))
        return {
          total: all.length,
          memories: all.slice(offset, offset + limit).map(item => summaryFields(item.memory, item.weight)),
        }
      },
    },
    {
      name: 'memory_save',
      description: 'Save a durable note to this DSH workspace\'s local long-term memory, or update an active one when id is given. Active memories are forgotten and archived automatically at the end of the workspace memory cycle unless reviewed; updating or saving a memory resets it to full weight, and pinned memories are never auto-archived. Archived memories cannot be updated or restored with this tool; only the user can restore them in DSH Settings. Use for stable project facts, decisions, conventions, and user preferences — not for transient progress. Never save API keys or other secrets.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Existing memory id to replace. Omit to create a new memory.' },
          title: { type: 'string', description: 'Short descriptive title.' },
          description: { type: 'string', description: 'One sentence about what the memory is for.' },
          type: { type: 'string', enum: MEMORY_TYPES, description: 'project (facts/decisions), reference (links/docs), or feedback (preferences/rules).' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Short keywords.' },
          content: { type: 'string', description: 'The full Markdown note.' },
          pinned: { type: 'boolean', description: 'Optional. Pin important memories so they appear first in the prompt index and are never auto-archived. Use sparingly.' },
        },
        required: ['title', 'content'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            type: { type: 'string', enum: MEMORY_TYPES },
            tags: { type: 'array', items: { type: 'string' } },
            updatedAt: { type: 'string' },
            action: { type: 'string', enum: ['created', 'updated'] },
            pinned: { type: 'boolean' },
            state: { type: 'string', enum: MEMORY_STATES },
          },
          required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt', 'action', 'pinned', 'state'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          const lines = [`${value.action === 'created' ? 'Saved new' : 'Updated'} memory [${value.id}] ${value.title}`]
          if (value.pinned) lines.push('This memory is pinned.')
          if (value.state === 'archived') lines.push('This memory is in the archive tier.')
          return textBlock(lines.join('\n'))
        },
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const content = requiredText(args, 'content')
        const title = requiredText(args, 'title')
        const description = optionalText(args, 'description')
        const type = optionalType(args)
        const tags = optionalTags(args)
        const id = optionalText(args, 'id')
        const pinned = optionalBoolean(args, 'pinned')
        const { workspace, session } = resolve(exec)
        const config = typeof getConfig === 'function' ? (getConfig() ?? {}) : {}
        settle(workspace.id, config)
        let memory
        let action
        if (id) {
          const active = (() => {
            try {
              return store.readMemory(workspace.id, id)
            } catch {
              return null
            }
          })()
          if (!active) {
            let archived = null
            try {
              archived = store.readMemoryAny(workspace.id, id)
            } catch {
              archived = null
            }
            if (archived?.state === 'archived') {
              throw new Error(`Memory "${id}" is archived. Assistant tools cannot update or restore archived memories; the user must restore it in DSH Settings first.`)
            }
          }
          const patch = { title, description, type, tags, content }
          if (pinned !== undefined) patch.pinned = pinned
          memory = store.updateMemory(workspace.id, id, patch, {
            sessionId: session.id,
          })
          action = 'updated'
        } else {
          try {
            memory = store.createMemory(workspace.id, { title, description, type, tags, content, pinned: pinned === true }, {
              sessionId: session.id,
            })
          } catch (error) {
            if (error?.code === 'DUPLICATE_TITLE' && typeof error.memoryId === 'string') {
              let duplicate = null
              try {
                duplicate = store.readMemoryAny(workspace.id, error.memoryId)
              } catch {
                duplicate = null
              }
              if (duplicate?.state === 'archived') {
                throw new Error(`An archived memory uses the title "${title}". Restore or delete it in DSH Settings before saving a new memory with the same title.`)
              }
            }
            throw error
          }
          action = 'created'
        }
        return { ...summaryFields(memory), action }
      },
    },
  ]
}
