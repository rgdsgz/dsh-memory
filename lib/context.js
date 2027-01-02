/**
 * Session → workspace resolution and the installation-boundary gate.
 *
 * Workspace membership is owned by DSH's WorkspaceRegistry. We never infer it
 * from `cwd`, because a working directory can be reused by unrelated sessions
 * and moved workspaces still keep their id.
 */

export function sessionCreatedAt(session) {
  const value = session?.header?.createdAt
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

export function findWorkspaceForSession(registry, sessionId) {
  if (!registry || typeof registry.list !== 'function' || typeof sessionId !== 'string') return undefined
  const workspaces = registry.list()
  if (!Array.isArray(workspaces)) return undefined
  for (const workspace of workspaces) {
    const ids = workspace?.sessionIds
    if (ids && typeof ids.includes === 'function' && ids.includes(sessionId)) return workspace
  }
  return undefined
}

/**
 * The workspace's main local directory, when one is known. Newer DSH
 * workspaces no longer carry `path` directly: the directory lives in the
 * workspace's default environment (`workspaceRegistry.environments`), so read
 * it from there and keep `workspace.path` only as a legacy/fallback field.
 */
export function workspaceDirectory(registry, workspace) {
  if (!workspace) return ''
  if (typeof workspace.path === 'string' && workspace.path.trim()) return workspace.path
  const environments = registry && registry.environments
  const environmentId = workspace.defaultEnvironmentId
  if (!environments || !environmentId) return ''
  try {
    if (typeof environments.mainDirectory === 'function') {
      const directory = environments.mainDirectory(environmentId)
      if (typeof directory === 'string' && directory.trim()) return directory
    }
    if (typeof environments.get === 'function') {
      const environment = environments.get(environmentId)
      const resources = environment && Array.isArray(environment.resources) ? environment.resources : []
      for (const resource of resources) {
        if (resource && resource.kind === 'dir' && typeof resource.path === 'string' && resource.path.trim()) {
          return resource.path
        }
      }
    }
  } catch {
    // A removed environment or an older registry shape simply has no path.
  }
  return ''
}

/**
 * @returns {{ok: true, workspace: object} | {ok: false, reason: string}}
 */
export function resolveEligibleWorkspace(registry, store, session) {
  if (!session) return { ok: false, reason: 'no-session' }
  const installedAt = store.ensureState().installedAt
  const createdAt = sessionCreatedAt(session)
  if (createdAt === undefined) return { ok: false, reason: 'no-created-at' }
  if (createdAt < installedAt) return { ok: false, reason: 'before-install' }
  const workspace = findWorkspaceForSession(registry, session.id)
  if (!workspace) return { ok: false, reason: 'no-workspace' }
  if (typeof store.isWorkspaceArchived === 'function' && store.isWorkspaceArchived(workspace.id)) {
    return { ok: false, reason: 'workspace-archived' }
  }
  store.ensureWorkspace({
    id: workspace.id,
    title: typeof workspace.title === 'string' ? workspace.title : null,
    path: workspaceDirectory(registry, workspace) || null,
    createdAt: typeof workspace.createdAt === 'string' ? workspace.createdAt : undefined,
  })
  return { ok: true, workspace }
}

export function eligibilityMessage(reason) {
  switch (reason) {
    case 'no-session':
      return 'dsh-memory: no session is attached to this tool call, so workspace memory is unavailable.'
    case 'no-created-at':
      return 'dsh-memory: this session has no creation time, so workspace memory is unavailable.'
    case 'before-install':
      return 'dsh-memory is inactive for sessions created before the plugin was installed. This older session is intentionally ignored.'
    case 'no-workspace':
      return 'dsh-memory only serves sessions that belong to a DSH workspace. Add this session to a workspace first.'
    case 'workspace-archived':
      return 'dsh-memory is paused for this workspace because the workspace is archived. Restore the workspace from the memory archive area in DSH Settings to resume memory.'
    default:
      return 'dsh-memory: workspace memory is unavailable for this session.'
  }
}
