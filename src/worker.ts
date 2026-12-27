import { languageSetting } from './shared/i18n'
import { actionLifetimeMs, activitySource, toolAction } from './worker/activity'
import type { Disposable, OrcaWorkerApi } from 'orca/worker'
import { cli, cliCategory, type ReadCli } from './worker/cli'
import { botSource } from './worker/bots'
import { Sessions, merge, seated, type Space } from './worker/roster'
import type { Seat, Studio, Action, Status } from './shared/protocol'

let stop: (() => void) | undefined
export function deactivate() {
  stop?.()
  stop = undefined
}

export default async function activate(orca: OrcaWorkerApi) {
  return start(orca)
}
export async function start(orca: OrcaWorkerApi, read?: ReadCli) {
  deactivate()
  const resources: Disposable[] = []
  let timer: number | undefined
  const controller = new AbortController()
  let disposed = false
  stop = () => {
    disposed = true
    clearTimeout(timer)
    controller.abort()
    for (const resource of resources) resource.dispose()
  }
  // 同类命令会按 Bot 并发执行。整轮结束再确认恢复，避免一次成功掩盖另一条持续失败。
  const previousErrors = new Map<string, Set<string | number>>()
  const errors = new Map<string, Set<string | number>>()
  function observe(command: string) {
    const started = Date.now()
    const codes = errors.get(command) ?? new Set<string | number>()
    errors.set(command, codes)
    return (code: string | number, bytes = 0) => {
      if (disposed || codes.has(code)) return
      codes.add(code)
      if (!previousErrors.get(command)?.has(code))
        orca.log?.(`${command} code=${code} ${Date.now() - started}ms ${bytes}B`)
    }
  }
  const query: ReadCli = async <T>(args: string[]) => {
    if (disposed) return undefined
    const failed = observe(cliCategory(args))
    if (!read) return cli<T>(args, undefined, controller.signal, failed)
    const result = await read<T>(args)
    if (result === undefined) failed('UNAVAILABLE')
    return result
  }
  const source = botSource(query)
  const sessions = new Sessions()
  const activity = activitySource(query, sessions)
  let rotation = 0
  const times = await orca.storage.get('finished')
  if (disposed) return
  if (times && typeof times === 'object' && !Array.isArray(times))
    source.restore(times as Record<string, number>)
  let settings = await orca.settings.get()
  if (disposed) return
  let selected: string | undefined
  let live: Seat[] = [],
    warning: string | undefined
  const minutes = () => Number(settings.completedRetentionMinutes ?? 15)
  const visible = () => seated(live, minutes(), settings.showIdleStaff === true)
  let revision = Date.now()
  // 只用完整轮次的可见成员作基线。轮询开始时重新算 visible() 会漏掉刚到期的工位。
  let confirmed: Seat[] = []
  // 首次缺失时保留原始身份，保座期间 Host 可能暂时无法提供终端 ID。
  let missing = new Map<string, Seat>()
  function state(absent?: Map<string, Seat>): Studio {
    const seats = visible()
    const present = new Set(seats.map((s) => s.id))
    const departed: string[] = []
    for (const old of confirmed) {
      if (present.has(old.id)) continue
      const current = live.find((s) => s.id === old.id)
      // 已从 seated 过滤掉的完工记录，或连续两次完整采集都找不到的成员。
      const expired = current?.state === 'completed' || current?.state === 'failed'
      if (!absent) {
        // 预览和工具事件不能在终帧前撤掉待确认的工位，否则面板将失去离场起点。
        if (expired || (!current && missing.has(old.id))) seats.push(old)
        continue
      }
      const firstMiss = missing.get(old.id)
      if (!expired && !(firstMiss && absent.has(old.id))) continue
      // 最后一次 worker-read 仍可能把此前缺报的成员绑定到在座会话。
      if (seats.some((s) => sessions.matches(firstMiss ?? old, s))) continue
      departed.push(old.id)
    }
    if (absent) {
      missing = absent
      confirmed = seats.filter((s) => s.role !== 'Bot')
    }
    // Orca 要求所有请求响应和推送都是纯 JSON，移除可选字段的 undefined。
    const language = languageSetting(settings.language)
    return JSON.parse(JSON.stringify({ selected, revision: ++revision, seats, departed, warning, language }))
  }
  const post = (absent?: Map<string, Seat>) => {
    const snapshot = state(absent)
    if (!disposed) orca.panels.post('studio', snapshot)
    return snapshot
  }
  // 快照时间取状态实际开始时刻。请求返回时间可能晚于在途收到的事件。
  const observed = new Set<string>()
  const changes = new Map<string, { at: number; state: Status }>()
  const actions = new Map<string, { at: number; kind: Action }>()
  function applyEvents(seat: Seat) {
    const status = changes.get(seat.id)
    if (status) {
      // 单次对话结束不代表协调中的派工结束，暂停态也由 Bot 目录控制。
      if (
        (seat.stateSince ?? 0) > status.at ||
        (seat.role === 'Bot' &&
          status.state === 'idle' &&
          (seat.state === 'working' || seat.state === 'paused'))
      )
        changes.delete(seat.id)
      else {
        seat.state = status.state
        seat.stateSince = status.at
        if (seat.role !== 'Bot') seat.waitingSince = undefined
        seat.finished = ['completed', 'failed'].includes(status.state) ? status.at : undefined
      }
    }
    if (seat.role === 'Worker' && seat.state === 'working') seat.action = activity.current(seat.id)
    const key = seat.terminalId ?? seat.id
    const tool = actions.get(key)
    if (tool) {
      if ((seat.stateSince ?? 0) > tool.at || Date.now() - tool.at > actionLifetimeMs) actions.delete(key)
      else seat.action = tool.kind
    }
  }
  let running: Promise<Studio> | undefined
  let lastSpaces: Space[] = []
  async function hostRows(onError: () => void) {
    const { workspaces } = await orca.host.call('workspace.list', { includeStatus: true })
    if (disposed) return []
    return Promise.all(
      workspaces.map(async (w) => ({
        ...w,
        agents: (
          await orca.host.call('agents.list', { workspaceId: w.id }).catch(() => {
            onError()
            return { agents: lastSpaces.find((space) => space.id === w.id)?.agents ?? [] }
          })
        ).agents
      }))
    )
  }
  async function collect() {
    let partial = false
    let spaces = lastSpaces
    const prior = confirmed
    const previousById = new Map(prior.map((s) => [s.id, s]))
    const agents = prior.filter((s) => s.role === 'Agent')
    const agentBySession = new Map(agents.filter((s) => s.sessionId).map((s) => [s.sessionId, s]))
    function reconcile(rows: Seat[], complete = false) {
      const show = settings.showTerminalAgents !== false
      const ids = new Set(rows.map((s) => s.id))
      const absent = new Map<string, Seat>()
      function hold(s: Seat) {
        if (ids.has(s.id)) return false
        absent.set(s.id, s)
        return !complete || !missing.has(s.id)
      }
      // 同一派工恢复后的首帧可能只有家族名；继续使用已知项目归属直到详情到达。
      const located = rows.map((s) => {
        if (s.role !== 'Worker' || s.workspaceId || s.path) return s
        const old = previousById.get(s.id)
        return old
          ? {
              ...s,
              workspaceId: old.workspaceId,
              path: old.path,
              model: old.model,
              sessionId: old.sessionId
            }
          : s
      })
      const workers = located.concat(prior.filter((s) => s.role === 'Worker' && hold(s)))
      const mergedAgents = new Set<string>()
      live = merge(workers, spaces, show, observed, sessions, (id, session) => {
        mergedAgents.add(id)
        const old = session && agentBySession.get(session)
        if (old) mergedAgents.add(old.id)
      })
      // workspace.list 偶尔缺行时，已有派工不能从 projectId 分组跳到路径分组。
      for (const seat of live) {
        const old = previousById.get(seat.id)
        if (seat.role === 'Worker' && !seat.workspaceId && old?.projectId && seat.path === old.path) {
          seat.projectId = old.projectId
          seat.project = old.project
          seat.branch = old.branch
        }
      }
      if (show) {
        const hostIds = new Set(live.filter((s) => s.role === 'Agent').map((s) => s.id))
        for (const seat of live) {
          if (seat.role === 'Agent' && seat.sessionId) {
            const old = agentBySession.get(seat.sessionId)
            if (old && !hostIds.has(old.id) && !ids.has(old.id)) seat.id = old.id
          }
          ids.add(seat.id)
        }
        for (const agent of agents) {
          // 即便 Host 暂时漏报，worker-show 仍可能指向原终端。
          if (mergedAgents.has(agent.id) || workers.some((s) => sessions.matches(s, agent))) continue
          if (hold(agent)) live.push({ ...agent })
        }
      }
      live.forEach(applyEvents)
      return absent
    }
    const host = hostRows(() => {
      partial = true
    })
      .then((rows) => {
        if (disposed) return
        spaces = rows
        if (!partial) lastSpaces = rows
      })
      .catch(() => {
        partial = true
      })
    const botsFailed = observe('bot collection')
    const bots = await source
      .list(
        minutes(),
        async (data) => {
          if (!disposed) await orca.storage.set('finished', data)
        },
        (rows) => {
          if (disposed) return
          reconcile(rows)
          post()
        }
      )
      .catch(() => {
        botsFailed('COLLECTION_FAILED')
        return { seats: [], degraded: true }
      })
    if (disposed) return state()
    await host
    if (disposed) return state()
    warning =
      [partial ? 'Host' : null, bots.degraded ? 'Bot CLI' : null].filter(Boolean).join(' · ') ||
      undefined
    const complete = !partial && !bots.degraded
    let absent = reconcile(bots.seats, complete)
    if (!partial)
      for (const id of observed)
        if (!spaces.some((w) => w.agents.some((a) => a.terminalId === id))) observed.delete(id)
    const ids = new Set(live.flatMap((s) => [s.id, s.terminalId]))
    if (complete)
      for (const map of [actions, changes]) for (const id of map.keys()) if (!ids.has(id)) map.delete(id)
    const workers = live.filter((s) => s.role === 'Worker' && s.state === 'working')
    if (!bots.degraded) activity.prune(new Set(workers.map((s) => s.id)))
    const eligible = workers.filter((s) => !actions.has(s.terminalId ?? s.id))
    if (eligible.length) {
      // 动作采样可能较慢，先展示最新进度，离座留到整轮结束再确认。
      post()
      const offset = rotation % eligible.length
      const batch = eligible.slice(offset).concat(eligible.slice(0, offset)).slice(0, 4)
      rotation += batch.length
      await Promise.all(
        batch.map(async (seat) => {
          await activity.update(seat.id)
          if (disposed) return
          const previous = seat.action
          applyEvents(seat)
          if (previous !== seat.action) post()
        })
      )
    }
    if (disposed) return state()
    if (live.some((a) => a.role === 'Agent' && workers.some((w) => sessions.has(w.id, a.sessionId))))
      absent = reconcile(bots.seats, complete)
    // worker-read 可能补全会话绑定。只在最终合并后确认一次，响应与推送使用同一帧。
    const snapshot = post(complete ? absent : undefined)
    if (complete) sessions.prune(confirmed, spaces)
    return snapshot
  }
  function refresh() {
    if (disposed) return Promise.resolve(state())
    if (!running) {
      const failed = observe('refresh')
      running = collect()
        .catch((error) => {
          failed('REFRESH_FAILED')
          throw error
        })
        .finally(() => {
          for (const [command, codes] of errors) previousErrors.set(command, codes)
          errors.clear()
          running = undefined
        })
    }
    return running
  }
  resources.push(
    orca.panels.handle('getState', () => {
      if (!live.length) return refresh()
      schedule()
      return state()
    })
  )
  resources.push(orca.panels.handle('refresh', refresh))
  resources.push(
    orca.panels.handle('setView', (view) => {
      selected = view.selected
      if (!live.length) return refresh()
      return post()
    })
  )
  resources.push(
    orca.panels.handle('focusTarget', async ({ id, itemId }) => {
      const seat = visible().find((s) => s.id === id)
      if (!seat) return false
      try {
        // 按最新工位解析，避免旧面板传来的 chat 或 terminal 标记把派工导向来源 Bot。
        if (seat.role === 'Bot') {
          const target = itemId ? seat.items?.find((i) => i.id === itemId)?.chat : seat.chat
          if (target?.id) {
            const result = await query([
              'bot',
              'chats',
              'open',
              '--chat',
              target.id,
              '--bot',
              seat.name,
              '--focus'
            ]).catch(() => undefined)
            if (disposed) return false
            if (result) return 'chat' as const
          }
        } else if (seat.terminalId) {
          const focused = await orca.host.call('terminal.focus', { terminalId: seat.terminalId }).then(
            (r) => r.focused,
            () => false
          )
          if (disposed) return false
          if (focused) return true
        }
        const { workspaceId } = seat
        if (
          workspaceId &&
          (await orca.host.call('workspace.open', { workspaceId }).then(
            (r) => r.opened,
            () => false
          ))
        )
          return true
        if (disposed || seat.role !== 'Bot') return false
        return (await orca.host.call('commands.run', { action: 'view.tasks' })).ran
          ? ('tasks' as const)
          : false
      } catch {
        return false
      }
    })
  )

  function schedule() {
    if (disposed || timer) return
    timer = setTimeout(() => {
      timer = undefined
      void refresh().catch(() => {}) // refresh 已统一记录异常
    }, 300)
  }
  resources.push(
    orca.settings.onDidChange(async () => {
      const next = await orca.settings.get()
      const changed = languageSetting(settings.language) !== languageSetting(next.language)
      settings = next
      if (changed) post()
      schedule()
    })
  )
  for (const event of ['workspace.changed', 'workspace.created', 'workspace.removed'] as const)
    resources.push(
      orca.events.on(event, (e) => {
        if (
          event !== 'workspace.changed' ||
          ('context' in e &&
            e.context?.workspaceId?.startsWith('folder:') &&
            !live.some((s) => s.workspaceId === e.context?.workspaceId))
        )
          source.invalidate()
        schedule()
      })
    )
  resources.push(
    orca.events.on('agent.status.changed', (e) => {
      if (e.terminalId) {
        if (e.state === 'done') observed.delete(e.terminalId)
        else observed.add(e.terminalId)
      }
      const seat = live.find(
        (s) =>
          (e.terminalId && s.terminalId === e.terminalId) ||
          (e.sessionId &&
            (s.sessionId === e.sessionId || (s.role === 'Worker' && sessions.has(s.id, e.sessionId))))
      )
      const at = e.mainAgent?.stateStartedAt ?? e.receivedAt
      if (seat && at >= (seat.stateSince ?? 0)) {
        const status =
          e.state !== 'done'
            ? e.state
            : seat.role === 'Bot'
              ? 'idle'
              : e.mainAgent?.outcome === 'failure'
                ? 'failed'
                : 'completed'
        changes.set(seat.id, { at, state: status })
        applyEvents(seat)
        post()
      }
      schedule()
    })
  )
  for (const hook of ['agent.tool.before', 'agent.tool.after'] as const)
    resources.push(
      orca.hooks.on(hook, (e) => {
        const match = live.filter(
          (s) =>
            s.role !== 'Bot' && s.state === 'working' && s.path && e.workspaceId?.endsWith('::' + s.path)
        )
        const seat =
          (e.terminalId && live.find((s) => s.terminalId === e.terminalId)) ||
          (match.length === 1 ? match[0] : undefined)
        const key = seat?.terminalId ?? seat?.id ?? e.terminalId
        const kind = toolAction(e.tool, e.input)
        if (key) actions.set(key, { at: Date.now(), kind })
        if (!seat) {
          schedule()
          return
        }
        const prev = seat.action
        applyEvents(seat)
        if (seat.action !== prev) post()
      })
    )
}
