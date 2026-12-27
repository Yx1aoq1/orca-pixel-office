import { taskRole, type Chat, type Seat, type Status } from '../shared/protocol'
import { cli, type ReadCli } from './cli'
import { retained } from './roster'

type Bot = { id: string; name: string; agent: string; paused: boolean }
type Job = {
  dispatchId: string
  title: string
  state: Status
  startedAt: number
  workspace: string
  source?: { title?: string; source: string }
  agent: string
}
type Item = {
  uid: string
  chat?: Chat
  status: string
  title: string
  updatedAt: number
}
type Config = { model?: string; effort?: string }
type Detail = {
  title?: string
  taskTitle?: string
  summary?: string
  settings?: { runtime?: Config; configured?: Config }
  activity?: string
  workspace?: string
  terminal?: string
  terminalState?: string
  runId: string
  taskId: string
}
// 只投影展示所需的标量，原始观测、任务正文和配置对象均不进入缓存。
export function projectDetail(d: Detail) {
  const { activity, workspace, terminal, terminalState, runId, taskId, settings } = d
  const specialty = taskRole((d.taskTitle || d.title || d.summary || '').split(/\r?\n/, 1)[0])
  return {
    activity,
    workspace,
    terminal,
    terminalState,
    runId,
    taskId,
    specialty,
    model: settings?.runtime?.model || settings?.configured?.model,
    effort: settings?.runtime?.effort || settings?.configured?.effort,
    checked: Date.now(),
    briefChecked: false
  }
}
type Finished = Record<string, number>

type ChatRow = Chat & {
  home?: boolean
  self?: boolean
  active?: boolean
  lastActivityAt?: number
  updatedAt?: number
  closed?: boolean
}
function metadata({ id, title }: Chat): Chat {
  return { id, title }
}
export function botSource(read: ReadCli = cli) {
  const directoryChats = new Map<string, { until: number; rows: ChatRow[] }>()
  async function chats(bot: Bot, onFailure: () => void) {
    const cached = directoryChats.get(bot.id)
    if (cached && cached.until > Date.now()) return cached.rows
    const result = await read<{ chats: ChatRow[] }>(['bot', 'chats', '--bot', bot.name])
    if (!Array.isArray(result?.chats)) {
      onFailure()
      return cached?.rows ?? []
    }
    const rows = result.chats
      .filter((c) => !c.closed && c.id)
      .map(({ id, title, home, active, self, lastActivityAt, updatedAt }) => ({
        id,
        title,
        home,
        active: active || self,
        updatedAt: lastActivityAt || updatedAt || 0
      }))
      .sort((a, b) => Number(!!b.active) - Number(!!a.active) || b.updatedAt - a.updatedAt)
    directoryChats.set(bot.id, { until: Date.now() + 30000, rows })
    return rows
  }
  const cache = new Map<string, ReturnType<typeof projectDetail>>()
  const observed = new Set<string>()
  const waiting = new Map<string, number>()
  let directory: { bots: Bot[]; until: number } | undefined
  let finished: Finished = {}
  function invalidate() {
    // 失效只要求下轮重查。读取失败时仍可展示上次确认的常驻 Bot。
    if (directory) directory.until = 0
    directoryChats.clear()
  }
  return {
    restore(data: Finished) {
      finished = data
    },
    invalidate,
    async list(
      minutes: number,
      save: (times: Finished) => Promise<void>,
      publish?: (seats: Seat[]) => void
    ) {
      let degraded = false
      if (!directory || directory.until <= Date.now()) {
        const result = await read<{ bots: Bot[] }>(['bot', 'list'])
        if (Array.isArray(result?.bots)) {
          directory = {
            bots: result.bots.map(({ id, name, agent, paused }) => ({ id, name, agent, paused })),
            until: Date.now() + 30000
          }
        } else degraded = true
      }
      if (!directory) return { seats: [], degraded: true }
      const { bots } = directory
      const next: Finished = {}
      // 区分任务存在但无完成时间、查不到任务和请求失败。只有第一种允许估算。
      const runTasks = new Map<string, Promise<Map<string, number | undefined> | undefined>>()
      async function completion(run: string, task: string) {
        if (!runTasks.has(run)) {
          const request = read<{ tasks: { id: string; completed_at?: string }[] }>([
            'orchestration',
            'task-list',
            '--run',
            run,
            '--full'
          ]).then((result) => {
            if (!Array.isArray(result?.tasks)) return undefined
            return new Map(
              result.tasks.map((t) => [t.id, t.completed_at ? Date.parse(t.completed_at) : undefined])
            )
          })
          runTasks.set(run, request)
        }
        const times = await runTasks.get(run)
        if (!times?.has(task)) return null
        const time = times.get(task)
        return time === undefined || Number.isFinite(time) ? time : null
      }
      const rows = await Promise.all(
        bots.map(async (bot) => {
          const [work, inbox, botChats] = await Promise.all([
            read<{ items: Job[] }>(['bot', 'work', 'list', '--bot', bot.name]),
            read<{ botId?: string; items: Item[] }>(['bot', 'item', 'list', '--bot', bot.name]),
            chats(bot, () => {
              degraded = true
            })
          ])
          if (!Array.isArray(work?.items) || !Array.isArray(inbox?.items)) degraded = true
          if (inbox?.botId && inbox.botId !== bot.id) invalidate()
          const jobs = Array.isArray(work?.items) ? work.items.filter((j) => j.dispatchId) : []
          const pending = Array.isArray(inbox?.items)
            ? inbox.items.filter((i) => i.status === 'needs_you')
            : []
          const updated = pending.map((i) => i.updatedAt).filter(Number.isFinite)
          const needs = pending.map((i) => i.title)
          // 只有 Bot 和待办关联聊天。派工的来源标题仅供展示。
          const primary = botChats.find((c) => c.home) ?? botChats[0]
          const lead: Seat = {
            chat: primary && metadata(primary),
            items: pending.map((i) => ({ id: i.uid, chat: i.chat?.id ? metadata(i.chat) : undefined })),
            waitingSince: updated.length ? Math.min(...updated) : undefined,
            id: bot.id,
            role: 'Bot',
            name: bot.name,
            title: needs[0] || bot.name,
            model: bot.agent,
            source: 'Orca Bot',
            needs,
            state: bot.paused
              ? 'paused'
              : jobs.some((j) => !['completed', 'failed'].includes(j.state))
                ? 'working'
                : 'idle',
            action: 'thinking'
          }
          return { lead, jobs }
        })
      )
      // 首次启动分批补查历史完成时间。只缓存时间戳，丢弃 CLI 返回的任务正文。
      const seats: Seat[] = rows.map((r) => r.lead)
      const entries = rows.flatMap(({ lead, jobs }) => jobs.map((job) => ({ lead, job })))
      const active = entries.filter(({ job: j }) => !['completed', 'failed'].includes(j.state))
      const settled = entries.filter(({ job: j }) => ['completed', 'failed'].includes(j.state))
      for (const { job: j } of settled) {
        const id = j.dispatchId
        if (observed.delete(id)) next[id] = Date.now()
        if (finished[id]) next[id] = finished[id]
      }
      let budget = 4
      const pending = settled.filter(({ job: j }) => {
        if (!minutes) return false
        const time = next[j.dispatchId]
        if (time) return retained(j.state, time, minutes, Date.now())
        if (budget === 0) return false
        budget--
        return true
      })
      const queue = [...active, ...pending]
      const workers: Seat[] = []
      function workerSeat({ job: j, lead }: (typeof entries)[number]): Seat {
        const id = j.dispatchId,
          d = cache.get(id)
        const state =
          j.state === 'working' && (d?.activity === 'blocked' || d?.activity === 'waiting')
            ? d.activity
            : j.state
        if (state === 'blocked' || state === 'waiting') {
          if (!waiting.has(id)) waiting.set(id, Date.now())
        } else waiting.delete(id)
        return {
          id,
          owner: lead.id,
          role: 'Worker',
          name: j.agent,
          title: j.title,
          branch: j.workspace,
          started: j.startedAt,
          stateSince: next[id] || j.startedAt,
          waitingSince: waiting.get(id),
          finished: next[id],
          source: [lead.name, j.source?.source, j.source?.title].filter(Boolean).join(' · '),
          model: d?.model || j.agent,
          specialty: d?.specialty,
          effort: d?.effort,
          workspaceId: d?.workspace,
          path: d?.workspace?.split('::').at(1),
          terminalId: d?.terminalState === 'active' ? d.terminal : undefined,
          state,
          action: 'thinking'
        }
      }
      const newIds = new Set(
        active.filter((r) => !cache.has(r.job.dispatchId)).map((r) => r.job.dispatchId)
      )
      function preview() {
        const known = pending.filter((r) => next[r.job.dispatchId] && cache.has(r.job.dispatchId))
        publish?.(seats.concat([...active, ...known].map(workerSeat)))
      }
      if (newIds.size) preview()
      async function load() {
        for (let row = queue.shift(); row; row = queue.shift()) {
          const { job: j } = row,
            id = j.dispatchId
          const done = ['completed', 'failed'].includes(j.state)
          if (!done) observed.add(id)
          const cached = cache.get(id)
          let d = cached
          let detailFailed = false
          if (
            !d ||
            (!done && Date.now() - d.checked > 30000) ||
            (done && d.terminalState === 'active')
          ) {
            const detail = await read<Detail>(['orchestration', 'worker-show', '--dispatch', id])
            if (detail) {
              const fresh = projectDetail(detail)
              fresh.specialty ??= d?.specialty
              fresh.briefChecked = d?.briefChecked ?? false
              d = fresh
              cache.set(id, d)
            } else {
              detailFailed = true
              degraded = true
            }
          }
          if (done && !finished[id]) {
            const time =
              !detailFailed && d?.runId && d.taskId ? await completion(d.runId, d.taskId) : null
            if (time === null) degraded = true
            else if (time === undefined) next[id] ??= j.startedAt
            else next[id] = time
            if (!next[id] || !retained(j.state, next[id], minutes, Date.now())) continue
          }
          if (d && d !== cached && !taskRole(j.title) && !d.specialty && !d.briefChecked) {
            // 只读首个任务段首行。查询失败时留待下次详情刷新重试。
            const brief = await read<{ preamble?: string }>([
              'orchestration',
              'brief',
              '--dispatch',
              id
            ]).catch(() => undefined)
            if (typeof brief?.preamble === 'string') {
              d.briefChecked = true
              const task = brief.preamble.split('=== TASK ===', 2)[1]?.trimStart()
              d.specialty = taskRole(task?.split(/\r?\n/, 1)[0] ?? '')
            }
          }
          workers.push(workerSeat(row))
          if (!done && newIds.delete(id) && d) preview()
        }
      }
      await Promise.all([load(), load(), load(), load()])
      const visibleIds = new Set(workers.map((s) => s.id))
      for (const map of [cache, waiting])
        for (const id of map.keys()) if (!visibleIds.has(id)) map.delete(id)
      const botIds = new Set(bots.map((b) => b.id))
      for (const id of directoryChats.keys()) if (!botIds.has(id)) directoryChats.delete(id)
      const updated = degraded ? { ...finished, ...next } : next
      if (JSON.stringify(updated) !== JSON.stringify(finished)) await save(updated)
      finished = updated
      return {
        seats: seats.concat(workers.sort((a, b) => Number(b.started) - Number(a.started))),
        degraded
      }
    }
  }
}
