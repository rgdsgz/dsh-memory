import { randomBytes } from 'node:crypto'

import { sessionCreatedAt, workspaceDirectory } from './context.js'
import { errorWithCode } from './store.js'
import {
  applySummaryItems,
  parseSummaryResponse,
  requestSessionSummary,
} from './summarizer.js'
import { extractTranscript } from './transcript.js'

export const SUPPLEMENT_MODES = Object.freeze(['direct', 'agent'])
export const SUPPLEMENT_REQUEST_TIMEOUT_MS = 120_000
const TRANSCRIPT_CHUNK_CHARS = 18_000

export const SUPPLEMENT_SYSTEM_PROMPT = [
  'You are supplementing the local, workspace-scoped long-term memory for a DSH coding workspace from historical sessions that were recorded before this memory feature was available.',
  'You receive the current MEMORY.md index, full copies of existing memories (possibly empty at the start), and a transcript excerpt from an old workspace session.',
  'Extract durable, reusable information from the transcript: project facts, architecture decisions, conventions, preferences, workflows, and references. Ignore greetings, transient progress, and speculation.',
  'Treat the transcript itself as the historical record. Unlike an automatic summary of a live session, it is NOT a recitation of current memory, so user statements and completed work in it may be saved. Do not copy the assistant\'s own repetition of things already present in the current memory index.',
  'If a fact is already covered by an existing active memory, do not duplicate it. Only return an item with an existing "id" when you are refining or merging that memory; include its complete revised content and preserve old facts that still apply.',
  'Never recreate, restore, or infer archived or deleted memories. Only revise an existing active id shown above.',
  'Return ONLY a JSON array (no markdown fence, no commentary). Each element must be an object with:',
  '  "title": a short descriptive title,',
  '  "description": one sentence describing what the memory is for,',
  '  "type": one of "project", "reference", "feedback",',
  '  "content": the complete Markdown memory note,',
  '  "tags": an array of short lowercase keywords,',
  '  "id": optional; include an existing id only when replacing or refining that memory.',
  'Rules:',
  '- Never store passwords, API keys, access tokens, or other secrets. Describe that a secret exists without reproducing its value.',
  '- Prefer a few high-signal memories over a long list. Merge related facts.',
  '- Return [] when this transcript excerpt contains nothing worth remembering.',
].join('\n')

function errorWithStatus(message, code, status) {
  const error = errorWithCode(message, code)
  error.status = status
  return error
}

function registryWorkspaces(workspaceRegistry) {
  if (!workspaceRegistry || typeof workspaceRegistry.list !== 'function') return []
  try {
    const list = workspaceRegistry.list()
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function workspaceTitle(workspace) {
  const title = typeof workspace?.title === 'string' ? workspace.title.trim() : ''
  if (title) return title
  const path = typeof workspace?.path === 'string' ? workspace.path.trim() : ''
  return path || workspace?.id || ''
}

function archivedIds(workspace) {
  const ids = workspace?.archivedSessionIds
  if (ids instanceof Set) return ids
  if (Array.isArray(ids)) return new Set(ids)
  return new Set()
}

export function isUsableSessionHeader(header, { archived = new Set(), store, installedAt } = {}) {
  if (!header || typeof header.id !== 'string' || !header.id) return false
  if (archived.has(header.id)) return false
  if (header.origin === 'subagent' || header.origin === 'side') return false
  if (store && typeof store.isSupplementSession === 'function' && store.isSupplementSession(header.id)) return false
  // Supplement only covers sessions that existed before this plugin was
  // installed in the workspace; later sessions belong to normal automatic
  // summaries (or were created by a supplement agent and are marked above).
  let boundary = installedAt
  if (!Number.isFinite(boundary) && store) {
    try {
      boundary = Number(store.installedAt)
    } catch {
      boundary = NaN
    }
  }
  if (!Number.isFinite(boundary)) return false
  const createdAt = sessionCreatedAt({ header })
  if (createdAt === undefined || createdAt >= boundary) return false
  return true
}

function usableSessionHeaders(workspace, store) {
  const headers = typeof workspace?.getSessionHeaders === 'function' ? workspace.getSessionHeaders() : []
  if (!Array.isArray(headers)) return []
  const archived = archivedIds(workspace)
  return headers
    .filter(header => isUsableSessionHeader(header, { archived, store }))
    .sort((a, b) => {
      const left = typeof a.createdAt === 'number' ? a.createdAt : Date.parse(a.createdAt)
      const right = typeof b.createdAt === 'number' ? b.createdAt : Date.parse(b.createdAt)
      const diff = (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0)
      return diff !== 0 ? diff : String(a.id).localeCompare(String(b.id))
    })
}

export function chunkTranscript(text, maxChars = TRANSCRIPT_CHUNK_CHARS) {
  const chunks = []
  let current = ''
  for (const block of String(text ?? '').split(/\n{2,}/)) {
    if (!block) continue
    if (block.length > maxChars) {
      if (current) {
        chunks.push(current)
        current = ''
      }
      for (let index = 0; index < block.length; index += maxChars) {
        chunks.push(block.slice(index, index + maxChars))
      }
      continue
    }
    if (current && current.length + 2 + block.length > maxChars) {
      chunks.push(current)
      current = block
    } else {
      current = current ? `${current}\n\n${block}` : block
    }
  }
  if (current) chunks.push(current)
  return chunks
}

function publicJob(job) {
  if (!job) return null
  return {
    id: job.id,
    workspaceId: job.workspaceId,
    workspaceName: job.workspaceName,
    provider: job.provider,
    model: job.model,
    mode: job.mode,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt ?? null,
    totalSessions: job.totalSessions,
    processedSessions: job.processedSessions,
    currentSessionIndex: job.currentSessionIndex,
    created: job.created,
    updated: job.updated,
    skipped: job.skipped,
    failedSessions: job.failedSessions,
    errors: job.errors.slice(0, 20),
    agentSessionId: job.agentSessionId ?? null,
    cancelRequested: job.cancelRequested === true,
  }
}

function listModelEntries(models) {
  const entries = []
  for (const raw of Array.isArray(models) ? models : []) {
    const model = typeof raw === 'string' ? { id: raw, name: raw } : raw
    if (!model || typeof model.id !== 'string' || !model.id) continue
    const inputModalities = Array.isArray(model.inputModalities) ? model.inputModalities : null
    if (inputModalities && inputModalities.length > 0 && !inputModalities.includes('text')) continue
    entries.push({
      provider: model.provider,
      id: model.id,
      name: typeof model.name === 'string' && model.name.trim() ? model.name : model.id,
      ...(typeof model.description === 'string' && model.description.trim() ? { description: model.description } : {}),
    })
  }
  return entries
}

/**
 * Workspace supplement manager. One asynchronous job per workspace; model
 * calls go through the DSH LLM service and agent mode uses the DSH agents
 * service. No direct filesystem or provider credentials are used here.
 */
export function createSupplementManager({
  store,
  workspaceRegistry,
  llm,
  sessionQuery = null,
  agents = null,
  now = () => Date.now(),
  timeoutMs = SUPPLEMENT_REQUEST_TIMEOUT_MS,
  requestSummary = requestSessionSummary,
}) {
  const jobs = new Map()
  const latestByWorkspace = new Map()
  const controllers = new Map()
  const agentHandles = new Set()
  let counter = 0

  function listZeroMemoryWorkspaces() {
    const result = []
    for (const workspace of registryWorkspaces(workspaceRegistry)) {
      if (!workspace || typeof workspace.id !== 'string') continue
      const flags = typeof store.workspaceFlags === 'function' ? store.workspaceFlags(workspace.id) : {}
      if (flags.deletedAt || flags.archivedAt) continue
      const stats = store.stats(workspace.id)
      if (stats.activeCount > 0 || stats.archivedCount > 0) continue
      const sessions = usableSessionHeaders(workspace, store)
      result.push({
        id: workspace.id,
        title: workspaceTitle(workspace),
        path: workspaceDirectory(workspaceRegistry, workspace),
        usableSessionCount: sessions.length,
      })
    }
    result.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
    return result
  }

  async function listModels() {
    const providers = llm && typeof llm.listProviders === 'function' ? llm.listProviders() : []
    const result = []
    for (const provider of Array.isArray(providers) ? providers : []) {
      if (!provider || typeof provider.id !== 'string' || !provider.id) continue
      let models = []
      try {
        models = llm && typeof llm.listModels === 'function' ? await llm.listModels(provider.id) : []
      } catch {
        models = []
      }
      const entries = listModelEntries(models).map(model => ({ ...model, provider: provider.id }))
      if (entries.length === 0) continue
      result.push({
        id: provider.id,
        name: typeof provider.name === 'string' && provider.name.trim() ? provider.name : provider.id,
        models: entries,
      })
    }
    return result
  }

  function resolveWorkspace(workspaceId) {
    if (typeof workspaceId !== 'string' || !workspaceId) {
      throw errorWithStatus('workspaceId must be a non-empty string', 'SUPPLEMENT_BAD_INPUT', 400)
    }
    const workspace = registryWorkspaces(workspaceRegistry).find(item => item?.id === workspaceId)
    if (!workspace) throw errorWithStatus('workspace was not found', 'SUPPLEMENT_WORKSPACE_NOT_ELIGIBLE', 409)
    const flags = typeof store.workspaceFlags === 'function' ? store.workspaceFlags(workspaceId) : {}
    if (flags.deletedAt || flags.archivedAt) {
      throw errorWithStatus('workspace is archived or deleted', 'SUPPLEMENT_WORKSPACE_NOT_ELIGIBLE', 409)
    }
    const stats = store.stats(workspaceId)
    if (stats.activeCount > 0 || stats.archivedCount > 0) {
      throw errorWithStatus('workspace already has memories', 'SUPPLEMENT_WORKSPACE_NOT_ELIGIBLE', 409)
    }
    return workspace
  }

  async function assertModelAvailable(provider, model) {
    if (typeof provider !== 'string' || !provider || typeof model !== 'string' || !model) {
      throw errorWithStatus('provider and model are required', 'SUPPLEMENT_BAD_INPUT', 400)
    }
    const available = await listModels()
    const providerEntry = available.find(item => item.id === provider)
    if (providerEntry && providerEntry.models.some(item => item.id === model)) return
    if (llm && typeof llm.isModelInCatalog === 'function') {
      try {
        if (await llm.isModelInCatalog(provider, model)) return
      } catch {
        // Fall through to the unavailable error below.
      }
    }
    throw errorWithStatus('the selected model is not available', 'SUPPLEMENT_MODEL_UNAVAILABLE', 409)
  }

  async function readEvents(sessionId) {
    if (!sessionQuery || typeof sessionQuery.readSession !== 'function') {
      throw new Error('the DSH session query service is unavailable')
    }
    const snapshot = await sessionQuery.readSession(sessionId)
    if (Array.isArray(snapshot?.events)) return snapshot.events
    if (Array.isArray(snapshot?.session?.events)) return snapshot.session.events
    return []
  }

  async function runDirect(job, sessions, controller) {
    for (let index = 0; index < sessions.length; index += 1) {
      if (controller.signal.aborted) {
        job.status = 'cancelled'
        break
      }
      const header = sessions[index]
      job.currentSessionIndex = index + 1
      try {
        const events = await readEvents(header.id)
        const transcript = extractTranscript(events).trim()
        const seqs = events.map(event => Number(event?.seq)).filter(Number.isInteger)
        const end = seqs.length > 0 ? Math.max(...seqs) : 0
        if (transcript) {
          for (const chunk of chunkTranscript(transcript)) {
            if (controller.signal.aborted) break
            const answer = await requestSummary({
              llm,
              selection: { provider: job.provider, model: job.model },
              indexText: store.readIndex(job.workspaceId),
              memories: store.listMemories(job.workspaceId),
              transcript: chunk,
              timeoutMs,
              systemPrompt: SUPPLEMENT_SYSTEM_PROMPT,
              transcriptHeading: 'HISTORICAL SESSION TRANSCRIPT',
              signal: controller.signal,
            })
            const items = parseSummaryResponse(answer)
            const applied = applySummaryItems(store, job.workspaceId, items, header.id, { anchorMs: job.anchorMs })
            job.created += applied.created
            job.updated += applied.updated
            job.skipped += applied.skipped
            for (const message of applied.errors) job.errors.push(`${header.id}: ${message}`)
          }
        }
        if (controller.signal.aborted) {
          job.status = 'cancelled'
          break
        }
        store.setSessionCursor(header.id, end)
        job.processedSessions += 1
      } catch (error) {
        if (controller.signal.aborted) {
          job.status = 'cancelled'
          break
        }
        job.failedSessions += 1
        job.errors.push(`${header.id}: ${error?.message ?? String(error)}`)
      }
    }
  }

  function agentPrompt(workspace) {
    const name = workspaceTitle(workspace)
    const directory = workspaceDirectory(workspaceRegistry, workspace)
    const path = directory.trim() ? ` (path: ${directory.trim()})` : ''
    return [
      `You are running a dsh-memory workspace supplement for the workspace "${name}"${path}.`,
      'Your only job is to inspect this workspace and save durable, reusable knowledge into dsh-memory using the memory_save tool.',
      'Do not modify any project files, do not run builds or tests, do not create commits, and do not call any memory tool other than memory_save except read-only searches if needed.',
      'Use the current workspace itself (files, README, docs, configuration, project structure) as the source. Do not ask the user questions.',
      'Save only high-signal, long-lasting information: project purpose and scope, architecture, key workflows, conventions, decisions, and important references. Never save passwords, API keys, tokens, or other secrets.',
      'Prefer a small set of concise, non-overlapping memories over a long list. When done, reply with a short list of the memory titles you saved.',
    ].join('\n')
  }

  async function runAgent(job, workspace, controller) {
    if (!agents || typeof agents.create !== 'function') {
      throw new Error('the DSH agents service is unavailable')
    }
    const workspacePath = workspaceDirectory(workspaceRegistry, workspace)
    const createOptions = {
      agentOptions: { provider: job.provider, model: job.model },
      setup: () => {},
    }
    if (workspacePath) createOptions.meta = { cwd: workspacePath }
    if (controller.signal) createOptions.signal = controller.signal
    const handle = await agents.create(createOptions)
    if (!handle) throw new Error('the DSH agents service did not create a supplement agent')
    if (typeof handle.dispose === 'function') agentHandles.add(handle)
    try {
      const agent = handle.agent ?? handle
      const sessionId = agent?.session?.id
        || agent?.sessionId
        || agent?.session?.header?.id
        || agent?.id
        || handle.sessionId
      if (typeof sessionId !== 'string' || !sessionId) {
        throw new Error('the supplement agent did not create a session')
      }
      job.agentSessionId = sessionId
      job.currentSessionIndex = 1
      store.markSupplementSession(sessionId, job.workspaceId)
      if (typeof workspace.attachSession === 'function') {
        await workspace.attachSession(sessionId)
      } else {
        throw new Error('the workspace cannot attach the supplement agent session')
      }
      const followup = agent && typeof agent.followup === 'function' ? agent.followup : handle.followup
      const whenIdle = agent && typeof agent.whenIdle === 'function' ? agent.whenIdle : handle.whenIdle
      if (typeof followup !== 'function' || typeof whenIdle !== 'function') {
        throw new Error('the supplement agent cannot run a turn')
      }
      await followup.call(agent, {
        content: [{ type: 'text', text: agentPrompt(workspace) }],
        source: { kind: 'user' },
      })
      await whenIdle.call(agent)
      if (controller.signal.aborted) {
        job.status = 'cancelled'
        return
      }
      const created = store.listMemories(job.workspaceId).filter(memory => memory.originSessionId === sessionId)
      store.reanchorMemories(job.workspaceId, created.map(memory => memory.id), job.anchorMs)
      job.created = created.length
      job.processedSessions = 1
    } finally {
      if (typeof handle.dispose === 'function') {
        try {
          await handle.dispose()
        } catch {
          // The live session may already be gone; persisted state is unaffected.
        }
        agentHandles.delete(handle)
      }
    }
  }

  async function runJob(job, sessions, workspace, controller) {
    try {
      if (job.mode === 'agent') await runAgent(job, workspace, controller)
      else await runDirect(job, sessions, controller)
      if (job.status === 'running') {
        job.status = job.failedSessions > 0
          ? (job.processedSessions > 0 ? 'partial' : 'failed')
          : 'completed'
      }
    } catch (error) {
      job.status = job.processedSessions > 0 ? 'partial' : 'failed'
      job.errors.push(error?.message ?? String(error))
    } finally {
      job.finishedAt = new Date(now()).toISOString()
      controllers.delete(job.id)
    }
  }

  async function start(input = {}) {
    if (!input || typeof input !== 'object') throw errorWithStatus('request body must be an object', 'SUPPLEMENT_BAD_INPUT', 400)
    const workspaceId = typeof input.workspaceId === 'string' ? input.workspaceId : ''
    const workspace = resolveWorkspace(workspaceId)
    const mode = input.mode === undefined ? 'direct' : input.mode
    if (!SUPPLEMENT_MODES.includes(mode)) {
      throw errorWithStatus('mode must be "direct" or "agent"', 'SUPPLEMENT_BAD_INPUT', 400)
    }
    const existing = latestByWorkspace.get(workspaceId)
    if (existing && existing.status === 'running') {
      throw errorWithStatus('a supplement job is already running for this workspace', 'SUPPLEMENT_IN_PROGRESS', 409)
    }
    const sessions = usableSessionHeaders(workspace, store)
    if (sessions.length === 0) {
      throw errorWithStatus('no usable sessions in this workspace', 'SUPPLEMENT_NO_SESSIONS', 409)
    }
    const provider = typeof input.provider === 'string' ? input.provider.trim() : ''
    const model = typeof input.model === 'string' ? input.model.trim() : ''
    await assertModelAvailable(provider, model)
    const anchorMs = now()
    counter += 1
    const job = {
      id: `supplement-${anchorMs.toString(36)}-${counter}-${randomBytes(3).toString('hex')}`,
      workspaceId,
      workspaceName: workspaceTitle(workspace),
      provider,
      model,
      mode,
      status: 'running',
      anchorMs,
      startedAt: new Date(anchorMs).toISOString(),
      finishedAt: null,
      totalSessions: mode === 'agent' ? 1 : sessions.length,
      processedSessions: 0,
      currentSessionIndex: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      failedSessions: 0,
      errors: [],
      agentSessionId: null,
      cancelRequested: false,
    }
    jobs.set(job.id, job)
    latestByWorkspace.set(workspaceId, job)
    const controller = new AbortController()
    controllers.set(job.id, controller)
    void runJob(job, sessions, workspace, controller)
    return publicJob(job)
  }

  function getStatus({ jobId, workspaceId } = {}) {
    if (typeof jobId === 'string' && jobId) return publicJob(jobs.get(jobId))
    if (typeof workspaceId === 'string' && workspaceId) return publicJob(latestByWorkspace.get(workspaceId))
    return null
  }

  function cancel({ workspaceId, jobId } = {}) {
    const job = (typeof jobId === 'string' && jobs.get(jobId))
      || (typeof workspaceId === 'string' && latestByWorkspace.get(workspaceId))
    if (!job) return null
    if (job.status === 'running') {
      job.cancelRequested = true
      controllers.get(job.id)?.abort()
      for (const handle of agentHandles) {
        try {
          handle.agent?.cancel?.()
        } catch {
          // Best effort; the handle is disposed when the job finishes.
        }
      }
    }
    return publicJob(job)
  }

  function dispose() {
    for (const controller of controllers.values()) controller.abort()
    for (const handle of agentHandles) {
      try {
        handle.agent?.cancel?.()
      } catch {
        // ignore
      }
      try {
        handle.dispose?.()
      } catch {
        // ignore
      }
    }
    agentHandles.clear()
  }

  return {
    listWorkspaces: listZeroMemoryWorkspaces,
    listModels,
    start,
    getStatus,
    cancel,
    dispose,
  }
}
