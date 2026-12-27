import { active, family, type Seat, type Status } from '../shared/protocol'

type HostAgent = {
  terminalId: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  title: string | null
  task?: { title: string } | null
  sessionId?: string | null
}
export type Space = {
  id: string
  name: string
  projectId?: string | null
  project?: string | null
  branch: string | null
  path: string
  status?: { state: string; terminalCount: number }
  agents: HostAgent[]
}

export function retained(state: Status, finished: number, minutes: number, now: number) {
  return (
    (state !== 'completed' && state !== 'failed') || (minutes > 0 && finished > now - minutes * 60000)
  )
}

// 同一仓库的 worktree 目录可能按分支命名，优先使用 Host 给出的项目名。
function projectName(space?: Space, path?: string) {
  return (
    space?.project?.trim() || (space?.path || path)?.split(/[\\/]/).filter(Boolean).pop() || space?.name
  )
}

// 一个派工可能恢复过多个会话。仅记录标识，直到派工离座。
export class Sessions {
  private ids = new Map<string, Set<string>>()
  remember(dispatch: string, id?: string | null) {
    if (!id) return
    const known = this.ids.get(dispatch) ?? new Set<string>()
    known.add(id)
    this.ids.set(dispatch, known)
  }
  has(dispatch: string, id?: string | null) {
    return !!id && !!this.ids.get(dispatch)?.has(id)
  }
  // 无论 Host 还是派工先消失，都要识别另一侧仍在座的同一成员。
  matches(a: Seat, b: Seat) {
    const worker = a.role === 'Worker' ? a : b
    const agent = a.role === 'Worker' ? b : a
    return (
      worker.role === 'Worker' &&
      agent.role === 'Agent' &&
      (this.has(worker.id, agent.sessionId) ||
        (!!agent.terminalId && agent.terminalId === worker.terminalId))
    )
  }
  // 派工到期后，Host 的 done 快照可能晚几秒才过期。在该回声消失前保留绑定。
  hasEndedEcho(agent: HostAgent) {
    if (agent.terminalId || agent.state !== 'done' || !agent.sessionId) return false
    for (const known of this.ids.values()) if (known.has(agent.sessionId)) return true
    return false
  }
  prune(rows: Seat[], spaces: Space[] = []) {
    const echoes = new Set(
      spaces.flatMap((w) =>
        w.agents.filter((a) => !a.terminalId && a.state === 'done').map((a) => a.sessionId)
      )
    )
    const present = new Set(rows.filter((s) => s.role === 'Worker').map((s) => s.id))
    for (const [id, known] of this.ids)
      if (!present.has(id) && ![...known].some((session) => echoes.has(session))) this.ids.delete(id)
  }
}
const normalized = (path?: string) => path?.replace(/\\/g, '/').replace(/\/+$/, '')
function echo(s: Seat, w: Space, a: HostAgent) {
  if (a.terminalId || !a.agent || s.started === undefined) return false
  if (s.workspaceId !== w.id && normalized(s.path) !== normalized(w.path)) return false
  const kind = family(a.agent)
  return (
    kind !== 'terminal' &&
    kind === family(s.model) &&
    a.stateStartedAt >= s.started &&
    (s.finished === undefined || a.stateStartedAt <= s.finished + 120000)
  )
}

// Host 的工作区 ID 与 CLI 记录可能不同。仅按完整路径或稳定 ID 关联，同名分支不能用于跳转。
export function merge(
  seats: Seat[],
  spaces: Space[],
  show: boolean,
  observed: ReadonlySet<string> = new Set(),
  sessions = new Sessions(),
  onMerged?: (id: string, sessionId?: string | null) => void
) {
  const claimed = new Set<HostAgent>()
  const result = seats.map((s) => {
    if (s.role === 'Bot') {
      const bot = spaces.find((w) => w.name === s.name && normalized(w.path)?.includes('/.orca/bots/'))
      if (!bot) return s
      for (const a of bot.agents) claimed.add(a)
      const current =
        bot.agents.find((a) => a.state === 'blocked' || a.state === 'waiting') ??
        bot.agents.find((a) => a.state === 'working')
      return {
        ...s,
        state: s.state !== 'paused' && current && current.state !== 'done' ? current.state : s.state,
        stateSince:
          current?.stateStartedAt ??
          bot.agents.reduce<number | undefined>(
            (last, a) => Math.max(last ?? 0, a.stateStartedAt),
            undefined
          ),
        terminalId: current?.terminalId || undefined,
        sessionId: current?.sessionId || undefined,
        workspaceId: bot.id,
        path: bot.path
      }
    }
    sessions.remember(s.id, s.sessionId)
    const space =
      spaces.find(
        (w) =>
          w.id === s.workspaceId || (s.terminalId && w.agents.some((a) => a.terminalId === s.terminalId))
      ) ?? spaces.find((w) => normalized(w.path) === normalized(s.path))
    const matches = space?.agents.filter((a) => !a.terminalId && a.task?.title === s.title)
    const agent =
      space?.agents.find((a) => s.terminalId && a.terminalId === s.terminalId) ??
      space?.agents.find((a) => sessions.has(s.id, a.sessionId)) ??
      (matches?.length === 1 ? matches[0] : undefined)
    if (agent) {
      claimed.add(agent)
      sessions.remember(s.id, agent.sessionId)
    }
    const state = s.state === 'working' && agent && agent.state !== 'done' ? agent.state : s.state
    return {
      ...s,
      state,
      waitingSince: agent && agent.state !== 'done' ? undefined : s.waitingSince,
      projectId: space?.projectId || undefined,
      project: projectName(space, s.path),
      branch: space ? space.branch || undefined : s.branch,
      path: space?.path || s.path,
      workspaceId: space?.id,
      terminalId: agent?.terminalId || undefined,
      stateSince: s.finished ?? agent?.stateStartedAt ?? s.stateSince,
      sessionId: agent?.sessionId || undefined
    }
  })
  const workers = result.filter((s) => s.role === 'Worker')
  if (show)
    for (const w of spaces)
      for (const [i, a] of w.agents.entries()) {
        const id = 'agent:' + (a.terminalId || a.sessionId || w.id + ':' + i)
        if (
          claimed.has(a) ||
          sessions.hasEndedEcho(a) ||
          workers.some((s) => sessions.has(s.id, a.sessionId) || echo(s, w, a)) ||
          (!a.terminalId && a.task && seats.some((s) => s.role === 'Bot') && a.state === 'done')
        ) {
          // 仍在 Host 名单中，仅因已被认领或属于派工回声而不再独立占座。
          onMerged?.(id, a.sessionId)
          continue
        }
        // 历史会话可永久停在 working。已关闭的工作区必须同时有终端和本次运行的事件佐证。
        const closed = w.status?.state === 'inactive' || w.status?.terminalCount === 0
        if (closed && (!a.terminalId || !observed.has(a.terminalId))) continue
        if (
          !a.terminalId &&
          a.state !== 'done' &&
          !['working', 'permission', 'active'].includes(w.status?.state || '')
        )
          continue
        result.push({
          role: 'Agent',
          id,
          name: w.name,
          projectId: w.projectId || undefined,
          project: projectName(w),
          branch: w.branch || undefined,
          model: a.agent ?? '',
          title: a.task?.title || a.title || w.name,
          source: 'Orca',
          state: a.state === 'done' ? 'completed' : a.state,
          finished: a.state === 'done' ? a.stateStartedAt : undefined,
          stateSince: a.stateStartedAt,
          sessionId: a.sessionId || undefined,
          started: a.stateStartedAt,
          path: w.path,
          workspaceId: w.id,
          terminalId: a.terminalId || undefined,
          action: 'thinking'
        })
      }
  return result
}

// Bot 常驻，闲置设置仅影响普通终端。
export function seated(rows: Seat[], minutes: number, showIdle = false, now = Date.now()) {
  const members = rows
    .filter((s) => s.role !== 'Bot')
    .flatMap((s) => {
      if (active(s)) return [s]
      if (
        (s.state === 'completed' || s.state === 'failed') &&
        retained(s.state, s.finished ?? 0, minutes, now)
      )
        return [s]
      return showIdle && s.role === 'Agent' ? [{ ...s, state: 'idle' as const }] : []
    })
  const leads = rows.filter((s) => s.role === 'Bot')
  return [...leads, ...members]
}
