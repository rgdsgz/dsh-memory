import z from '@deepseek-ai/schemastery'

import { resolveEligibleWorkspace } from './lib/context.js'
import { PROMPT_CONTEXT_NAME, PROMPT_CONTEXT_ORDER, renderMemoryContext } from './lib/prompt.js'
import { MemoryStore, defaultDataDir } from './lib/store.js'
import { summarizeSession } from './lib/summarizer.js'
import { createMemoryTools } from './lib/tools.js'

export const name = 'dsh-memory'
export const inject = ['tools', 'systemPrompt', 'workspaceRegistry', 'credentials']

export const CREDENTIAL_REF = 'DSH_MEMORY_API_KEY'
export const DEFAULT_BASE_URL = 'https://api.deepseek.com'
export const DEFAULT_MODEL = 'deepseek-chat'
export const SUMMARY_DEBOUNCE_MS = 1200

export const Config = z.object({
  baseUrl: z.string()
    .default(DEFAULT_BASE_URL)
    .description('OpenAI-compatible API base URL for the memory model.')
    .volatile(),
  model: z.string()
    .default(DEFAULT_MODEL)
    .description('Model name used for automatic memory summaries.')
    .volatile(),
  autoSummarize: z.boolean()
    .default(true)
    .description('Summarize new conversation into workspace memory after turns. Requires an API key in DSH Credentials.')
    .volatile(),
})

function readConfig(config, field) {
  const value = config?.[field]
  if (value && typeof value.get === 'function') return value.get()
  return value
}

function warn(...args) {
  try {
    console.warn('[dsh-memory]', ...args)
  } catch {
    // Logging must never make a background summary fail.
  }
}

export function apply(ctx, config = {}) {
  const store = new MemoryStore({ rootDir: defaultDataDir(process.env) })
  const workspaceRegistry = ctx.workspaceRegistry
  const credentials = ctx.credentials

  // First load creates the installation boundary. The file is never reset on
  // later loads, so a DSH restart does not make older sessions eligible.
  store.ensureState()

  ctx.effect(() => {
    const disposers = createMemoryTools({ store, workspaceRegistry }).map(tool => ctx.tools.register(tool))
    return () => {
      for (const dispose of disposers) {
        try {
          dispose?.()
        } catch {
          // One failed disposer must not keep the other tools registered.
        }
      }
    }
  })

  ctx.effect(() => ctx.systemPrompt.context({
    name: PROMPT_CONTEXT_NAME,
    order: PROMPT_CONTEXT_ORDER,
    required: true,
    interpolate: false,
    text: context => {
      try {
        const resolved = resolveEligibleWorkspace(workspaceRegistry, store, context?.session)
        if (!resolved.ok) return ''
        return renderMemoryContext(store, resolved.workspace)
      } catch (error) {
        warn('could not build memory context:', error?.message ?? error)
        return ''
      }
    },
  }))

  const timers = new Map()
  const running = new Set()
  const pending = new Map()
  const workspaceQueues = new Map()

  // Summaries are asynchronous, so two sessions in the same workspace can
  // overlap. Queue the read-index → request → apply cycle per workspace so
  // one session cannot overwrite a write that another session just made.
  async function serializeWorkspace(workspaceId, task) {
    const previous = workspaceQueues.get(workspaceId) ?? Promise.resolve()
    let release
    const gate = new Promise(resolve => { release = resolve })
    const tail = previous.catch(() => {}).then(() => gate)
    workspaceQueues.set(workspaceId, tail)
    await previous.catch(() => {})
    try {
      return await task()
    } finally {
      release()
      if (workspaceQueues.get(workspaceId) === tail) workspaceQueues.delete(workspaceId)
    }
  }

  async function run(session) {
    running.add(session.id)
    try {
      const auto = readConfig(config, 'autoSummarize')
      if (auto === false) return
      const resolved = resolveEligibleWorkspace(workspaceRegistry, store, session)
      if (!resolved.ok) return

      await serializeWorkspace(resolved.workspace.id, async () => {
        const cursor = store.getSessionCursor(session.id)
        const credential = await credentials.resolve(CREDENTIAL_REF)
        const apiKey = credential?.value
        if (!apiKey) return

        const baseUrl = readConfig(config, 'baseUrl') || DEFAULT_BASE_URL
        const model = readConfig(config, 'model') || DEFAULT_MODEL
        await summarizeSession({
          store,
          workspace: resolved.workspace,
          session,
          cursor,
          apiKey,
          baseUrl,
          model,
        })
      })
    } catch (error) {
      warn('automatic summary failed:', error?.message ?? error)
    } finally {
      running.delete(session.id)
      const next = pending.get(session.id)
      if (next) {
        pending.delete(session.id)
        schedule(next)
      }
    }
  }

  function schedule(session) {
    if (!session?.id) return
    const previous = timers.get(session.id)
    if (previous) clearTimeout(previous)
    const timer = setTimeout(() => {
      timers.delete(session.id)
      if (running.has(session.id)) {
        pending.set(session.id, session)
        return
      }
      void run(session)
    }, SUMMARY_DEBOUNCE_MS)
    // Do not keep a test process or a shutting-down host alive for a summary.
    if (typeof timer.unref === 'function') timer.unref()
    timers.set(session.id, timer)
  }

  ctx.effect(() => {
    const dispose = ctx.on('agent/turn-stopping', payload => {
      try {
        const session = payload?.agent?.session
        if (!session?.id) return
        const resolved = resolveEligibleWorkspace(workspaceRegistry, store, session)
        if (!resolved.ok) return
        schedule(session)
      } catch (error) {
        warn('could not schedule a summary:', error?.message ?? error)
      }
    })
    return () => {
      try {
        dispose?.()
      } catch {
        // Ignore disposal issues from an already-unloaded listener.
      }
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      pending.clear()
      workspaceQueues.clear()
    }
  })
}
