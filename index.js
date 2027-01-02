import z from '@deepseek-ai/schemastery'

import { resolveEligibleWorkspace } from './lib/context.js'
import {
  DEFAULT_MEMORY_CYCLE_DAYS,
  DEFAULT_REVIEW_BACK_FRACTION,
  DEFAULT_VERIFICATION_CYCLE_SECONDS,
  MEMORY_CYCLE_DAY_OPTIONS,
  REVIEW_BACK_FRACTION_OPTIONS,
  VERIFICATION_CYCLE_SECONDS_MAX,
  VERIFICATION_CYCLE_SECONDS_MIN,
  normalizeMemoryCycleDays,
  normalizeReviewBackFraction,
  normalizeVerificationCycleSeconds,
  resolveMemoryCycleMs,
} from './lib/forgetting.js'
import { PROMPT_CONTEXT_NAME, PROMPT_CONTEXT_ORDER, renderMemoryContext } from './lib/prompt.js'
import { MemoryStore, defaultDataDir } from './lib/store.js'
import { summarizeSession } from './lib/summarizer.js'
import { currentModelSelection } from './lib/session-semantic.js'
import { createSupplementManager } from './lib/supplement.js'
import { createMemoryTools } from './lib/tools.js'
import { registerMemoryRoutes } from './lib/web.js'
import {
  DEFAULT_RECALL_WEIGHTING,
  RECALL_WEIGHTING_OPTIONS,
  normalizeRecallWeighting,
} from './lib/recall.js'

export const name = 'dsh-memory'
export const inject = ['tools', 'systemPrompt', 'workspaceRegistry', 'llm', 'webServer', 'sessionQuery', 'agents']

export const SUMMARY_DEBOUNCE_MS = 1200

export const Config = z.object({
  autoSummarize: z.boolean()
    .default(true)
    .description('Summarize new conversation into workspace memory after turns using the current session model.')
    .volatile(),
  memoryCycleDays: z.union([...MEMORY_CYCLE_DAY_OPTIONS])
    .default(DEFAULT_MEMORY_CYCLE_DAYS)
    .description('Memory cycle in days (7, 14 or 28; default 14). A memory starts with full weight when written and is forgotten and archived at the end of the selected cycle unless reviewed.')
    .volatile(),
  reviewBackFraction: z.union([...REVIEW_BACK_FRACTION_OPTIONS])
    .default(DEFAULT_REVIEW_BACK_FRACTION)
    .description('How far a review moves a memory back along its forgetting curve: 1/8, 1/4 (default) or 1/3 of the selected cycle. Reviews are successful memory_search hits returned to the assistant, memory_read calls, and memory_save updates.')
    .volatile(),
  verificationCycleSeconds: z.number()
    .min(0)
    .max(VERIFICATION_CYCLE_SECONDS_MAX)
    .default(DEFAULT_VERIFICATION_CYCLE_SECONDS)
    .description(`Temporary verification override. When set to an integer from ${VERIFICATION_CYCLE_SECONDS_MIN} to ${VERIFICATION_CYCLE_SECONDS_MAX}, the forgetting cycle uses this many seconds instead of memoryCycleDays; 0 disables the override.`)
    .volatile(),
  recallWeighting: z.union([...RECALL_WEIGHTING_OPTIONS])
    .default(DEFAULT_RECALL_WEIGHTING)
    .description('How strongly a memory\'s current weight (recall strength) influences recall priority: 0 disables the weight term, 0.15 weak, 0.25 standard, 0.5 strong. The recall activation is normalized relevance + recallWeighting * ln(weight).')
    .volatile(),
  semanticSearchEnabled: z.boolean()
    .default(false)
    .description('Explicitly enable semantic memory search. Off by default; when off, search uses local keyword matching only and never calls a model or embeddings API.')
    .volatile(),
  semanticSearchMode: z.union(['session-model', 'custom-api'])
    .default('session-model')
    .description('Semantic-search source when enabled. "session-model" uses the model selected in each session through DSH (re-read on every search, so model switches apply immediately). "custom-api" uses the configured OpenAI-compatible embeddings endpoint.')
    .volatile(),
  embeddingProvider: z.union(['none', 'openai-compatible'])
    .default('none')
    .description('Embedding provider used only when semanticSearchEnabled is true and semanticSearchMode is "custom-api". "openai-compatible" calls {embeddingBaseUrl}/embeddings.')
    .volatile(),
  embeddingBaseUrl: z.string()
    .default('')
    .description('OpenAI-compatible embeddings endpoint base URL (for example https://api.openai.com/v1). Requests go to {baseUrl}/embeddings.')
    .volatile(),
  embeddingModel: z.string()
    .default('')
    .description('Embedding model id (for example text-embedding-3-small).')
    .volatile(),
  embeddingApiKey: z.string()
    .role('secret')
    .default('')
    .description('API key for the embedding provider. Stored in the DSH profile configuration and never shown back in the settings UI.')
    .volatile(),
  embeddingTimeoutMs: z.number()
    .min(1000)
    .max(120000)
    .step(1000)
    .default(20000)
    .description('Semantic-search request timeout in milliseconds (session-model rerank or custom embeddings API).')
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

/**
 * Snapshot the current values of the plugin configuration. Volatile schema
 * fields expose `.get()`; plain objects (tests and older profiles) are read
 * directly. Tool calls, automatic summaries and the settings API all take a
 * fresh snapshot so a change applies without reloading the plugin.
 */
export function readMemoryConfig(config = {}) {
  return {
    autoSummarize: readConfig(config, 'autoSummarize') !== false,
    memoryCycleDays: normalizeMemoryCycleDays(readConfig(config, 'memoryCycleDays')),
    reviewBackFraction: normalizeReviewBackFraction(readConfig(config, 'reviewBackFraction')),
    verificationCycleSeconds: normalizeVerificationCycleSeconds(readConfig(config, 'verificationCycleSeconds')),
    recallWeighting: normalizeRecallWeighting(readConfig(config, 'recallWeighting')),
    semanticSearchEnabled: readConfig(config, 'semanticSearchEnabled') === true,
    semanticSearchMode: readConfig(config, 'semanticSearchMode') === 'custom-api' ? 'custom-api' : 'session-model',
    embeddingProvider: readConfig(config, 'embeddingProvider') ?? 'none',
    embeddingBaseUrl: readConfig(config, 'embeddingBaseUrl') ?? '',
    embeddingModel: readConfig(config, 'embeddingModel') ?? '',
    embeddingApiKey: readConfig(config, 'embeddingApiKey') ?? '',
    embeddingTimeoutMs: readConfig(config, 'embeddingTimeoutMs') ?? 20000,
  }
}

export function apply(ctx, config = {}) {
  const store = new MemoryStore({ rootDir: defaultDataDir(process.env) })
  const workspaceRegistry = ctx.workspaceRegistry
  const getConfig = () => readMemoryConfig(config)

  // First load creates the installation boundary. The file is never reset on
  // later loads, so a DSH restart does not make older sessions eligible.
  store.ensureState()

  ctx.effect(() => {
    const disposers = createMemoryTools({
      store,
      workspaceRegistry,
      getConfig,
      llm: ctx.llm,
    }).map(tool => ctx.tools.register(tool))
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

  // The settings page talks to the plugin through authenticated Host routes.
  // Passing live configuration keeps capacity and embedding settings current.
  const supplement = createSupplementManager({
    store,
    workspaceRegistry,
    llm: ctx.llm,
    sessionQuery: ctx.sessionQuery,
    agents: ctx.agents,
  })
  ctx.effect(() => {
    const dispose = registerMemoryRoutes(ctx.webServer, { store, workspaceRegistry, getConfig, supplement })
    return () => {
      try {
        supplement.dispose()
      } catch {
        // Running jobs are best-effort cancelled during plugin unload.
      }
      try {
        dispose?.()
      } catch {
        // The web server may already be tearing down.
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
        const current = getConfig()
        return renderMemoryContext(store, resolved.workspace, {
          cycleDays: current.memoryCycleDays,
          cycleMs: resolveMemoryCycleMs(current),
        })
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

  async function run(session, agent = null) {
    running.add(session.id)
    try {
      if (typeof store.isSupplementSession === 'function' && store.isSupplementSession(session.id)) return
      const auto = readConfig(config, 'autoSummarize')
      if (auto === false) return
      const resolved = resolveEligibleWorkspace(workspaceRegistry, store, session)
      if (!resolved.ok) return
      const modelSelection = currentModelSelection(agent)
      if (!modelSelection) {
        warn('automatic summary skipped: the current session has no model selection')
        return
      }

      await serializeWorkspace(resolved.workspace.id, async () => {
        // The workspace may have been archived while this task waited in the
        // per-workspace queue; never write memories into an archived workspace.
        if (typeof store.isWorkspaceArchived === 'function' && store.isWorkspaceArchived(resolved.workspace.id)) return
        const cursor = store.getSessionCursor(session.id)
        const current = getConfig()
        await summarizeSession({
          store,
          workspace: resolved.workspace,
          session,
          cursor,
          llm: ctx.llm,
          modelSelection,
          cycleDays: current.memoryCycleDays,
          cycleMs: resolveMemoryCycleMs(current),
        })
      })
    } catch (error) {
      warn('automatic summary failed:', error?.message ?? error)
    } finally {
      running.delete(session.id)
      const next = pending.get(session.id)
      if (next) {
        pending.delete(session.id)
        schedule(next.session, next.agent)
      }
    }
  }

  function schedule(session, agent = null) {
    if (!session?.id) return
    const previous = timers.get(session.id)
    if (previous) clearTimeout(previous)
    const timer = setTimeout(() => {
      timers.delete(session.id)
      if (running.has(session.id)) {
        pending.set(session.id, { session, agent })
        return
      }
      void run(session, agent)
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
        if (typeof store.isSupplementSession === 'function' && store.isSupplementSession(session.id)) return
        const resolved = resolveEligibleWorkspace(workspaceRegistry, store, session)
        if (!resolved.ok) return
        schedule(session, payload.agent)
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
