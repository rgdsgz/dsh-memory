import { eligibilityMessage, resolveEligibleWorkspace } from './context.js'
import { MEMORY_TYPES } from './store.js'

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
  },
  required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt'],
  additionalProperties: false,
}

function summaryFields(memory) {
  return {
    id: memory.id,
    title: memory.title,
    description: memory.description,
    type: memory.type,
    tags: memory.tags ?? [],
    updatedAt: memory.updatedAt,
  }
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

/**
 * Build the four tools with the same closure so every call resolves the
 * Session's workspace and installation gate in exactly one place.
 */
export function createMemoryTools({ store, workspaceRegistry }) {
  const resolve = exec => {
    const session = exec?.agent?.session
    const result = resolveEligibleWorkspace(workspaceRegistry, store, session)
    if (!result.ok) throw new Error(eligibilityMessage(result.reason))
    return { workspace: result.workspace, session }
  }

  return [
    {
      name: 'memory_search',
      description: 'Search this DSH workspace\'s local long-term memory by keywords. Use this first when you need prior decisions, preferences, conventions, or project facts. Returns ranked matches with ids; use memory_read to see a full note.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords to search for. Chinese text and English words are both supported.' },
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
            matches: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  ...MEMORY_SUMMARY_SCHEMA.properties,
                  score: { type: 'number' },
                  snippet: { type: 'string' },
                },
                required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt', 'score', 'snippet'],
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
            lines.push('', `- [${match.id}] (${match.type}) ${match.title}`, `  ${match.description}`, `  ${match.snippet}`)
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
        return store.searchMemories(workspace.id, query, { limit, type })
      },
    },
    {
      name: 'memory_read',
      description: 'Read one full memory note from this DSH workspace\'s local long-term memory by its id (ids come from memory_search or memory_list).',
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
          },
          required: ['id', 'title', 'description', 'type', 'tags', 'content', 'createdAt', 'updatedAt'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          const header = [
            `# ${value.title}`,
            `id: ${value.id} · type: ${value.type} · updated: ${value.updatedAt}`,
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
        const memory = store.readMemory(workspace.id, id)
        if (!memory) throw new Error(`Memory "${id}" was not found in this workspace.`)
        return {
          id: memory.id,
          title: memory.title,
          description: memory.description,
          type: memory.type,
          tags: memory.tags ?? [],
          content: memory.content,
          createdAt: memory.createdAt,
          updatedAt: memory.updatedAt,
        }
      },
    },
    {
      name: 'memory_list',
      description: 'List the memory titles in this DSH workspace\'s local long-term memory, newest first. Use it to see what exists when a search does not find what you need.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Maximum number of memories to list (1–50, default 20).' },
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
          for (const memory of value.memories) lines.push(`- [${memory.id}] (${memory.type}) ${memory.title}`)
          return textBlock(lines.join('\n'))
        },
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const limit = clampLimit(args.limit, 20, 50)
        const type = optionalType(args)
        const { workspace } = resolve(exec)
        const all = store.listMemories(workspace.id).filter(memory => !type || memory.type === type)
        return { total: all.length, memories: all.slice(0, limit).map(summaryFields) }
      },
    },
    {
      name: 'memory_save',
      description: 'Save a durable note to this DSH workspace\'s local long-term memory, or update one when id is given. Use for stable project facts, decisions, conventions, and user preferences — not for transient progress. Never save API keys or other secrets.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Existing memory id to replace. Omit to create a new memory.' },
          title: { type: 'string', description: 'Short descriptive title.' },
          description: { type: 'string', description: 'One sentence about what the memory is for.' },
          type: { type: 'string', enum: MEMORY_TYPES, description: 'project (facts/decisions), reference (links/docs), or feedback (preferences/rules).' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Short keywords.' },
          content: { type: 'string', description: 'The full Markdown note.' },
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
          },
          required: ['id', 'title', 'description', 'type', 'tags', 'updatedAt', 'action'],
          additionalProperties: false,
        },
        render: (_args, value) => textBlock(
          `${value.action === 'created' ? 'Saved new' : 'Updated'} memory [${value.id}] ${value.title}`,
        ),
      },
      async execute(rawArgs, exec) {
        const args = asArgs(rawArgs)
        const content = requiredText(args, 'content')
        const title = requiredText(args, 'title')
        const description = optionalText(args, 'description')
        const type = optionalType(args)
        const tags = optionalTags(args)
        const id = optionalText(args, 'id')
        const { workspace, session } = resolve(exec)
        let memory
        let action
        if (id) {
          memory = store.updateMemory(workspace.id, id, { title, description, type, tags, content }, { sessionId: session.id })
          action = 'updated'
        } else {
          memory = store.createMemory(workspace.id, { title, description, type, tags, content }, { sessionId: session.id })
          action = 'created'
        }
        return { ...summaryFields(memory), action }
      },
    },
  ]
}
