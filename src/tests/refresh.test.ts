import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import type { Studio } from '../shared/protocol'
import { identity } from '../panel/presentation'
import { transitions } from '../panel/transitions'
import { beamFrame } from '../pixel/beam'
import type { ReadCli } from '../worker/cli'
import { botSource, projectDetail } from '../worker/bots'
import type { Space } from '../worker/roster'
import { start, deactivate } from '../worker'

const lead = { id: 'b', name: '协调', agent: 'codex', paused: false }
const job = {
  dispatchId: 'w',
  title: '父事项',
  agent: 'codex',
  state: 'working',
  startedAt: 1,
  workspace: 'main'
}
const detail = {
  taskId: 'task',
  runId: 'run',
  settings: { runtime: { model: 'gpt-6.3-astra', effort: 'high' } }
}
const terminal = {
  terminalId: 'T',
  agent: 'codex',
  state: 'working' as const,
  stateStartedAt: 100,
  title: 'task'
}
const space: Space = { id: 'host', name: '项目', branch: 'main', path: '/project', agents: [terminal] }
function scenario() {
  const data: Record<string, unknown> = {
    list: { bots: [lead] },
    chats: { chats: [] },
    item: { items: [] },
    work: { items: [job] },
    'worker-show': detail,
    'worker-read': { cursor: 'next', transcript: { messages: [] } },
    'task-list': { tasks: [{ id: 'task', completed_at: new Date(Date.now() - 60000).toISOString() }] },
    brief: { preamble: '=== TASK ===\n开发' }
  }
  const calls: string[][] = []
  const read: ReadCli = async <T>(args: string[]) => {
    calls.push(args)
    return (await data[args[1]]) as T
  }
  return { data, calls, read }
}
const save = async () => {}
function gate() {
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  return { wait, release }
}

// 用可控 Promise 精确安排 Host 与 CLI 到达顺序，避免依赖定时器。
async function harness(read: ReadCli, spaces: Space[]) {
  const events = new Map<string, (event?: unknown) => unknown>()
  const posts: Studio[] = []
  const writes: unknown[] = []
  const host = { spaces, offline: false, delay: Promise.resolve() }
  const on = (name: string, fn: (event?: unknown) => unknown) => {
    events.set(name, fn)
    return {
      dispose() {
        events.delete(name)
      }
    }
  }
  await start(
    {
      panels: { handle: on, post: (_: string, value: Studio) => posts.push(value) },
      settings: { get: async () => ({}), onDidChange: (fn: () => void) => on('settings', fn) },
      storage: { get: async () => null, set: async (_: string, value: unknown) => writes.push(value) },
      events: { on },
      hooks: { on },
      host: {
        async call(name: string, { workspaceId }: { workspaceId: string }) {
          if (host.offline) throw Error('offline')
          if (name === 'workspace.list') {
            await host.delay
            return {
              workspaces: host.spaces.map(({ id, name, path, branch, status, projectId, project }) => ({
                id,
                name,
                path,
                branch,
                status,
                projectId,
                project
              }))
            }
          }
          if (name === 'agents.list')
            return { agents: host.spaces.find((w) => w.id === workspaceId)?.agents }
          throw Error('refused')
        }
      }
    } as unknown as OrcaWorkerApi,
    read
  )
  return { events, host, posts, writes, refresh: () => events.get('refresh')!() as Promise<Studio> }
}

test('D1/D9 Windows Bot 回合结束后仍协调派工，暂停优先且保留最新完成时间', async () => {
  const { read, data } = scenario()
  const bot = { ...space, name: lead.name, path: 'C:\\Users\\alex\\.orca\\bots\\lead' }
  const h = await harness(read, [bot])
  try {
    const first = await h.refresh()
    assert.equal(first.seats[0].workspaceId, space.id)
    assert.equal(
      first.seats.some((s) => s.role === 'Agent'),
      false
    )
    h.events.get('agent.status.changed')!({ terminalId: 'T', state: 'done', receivedAt: 200 })
    h.host.spaces = [
      {
        ...bot,
        agents: [
          { ...terminal, state: 'done' },
          { ...terminal, state: 'done', stateStartedAt: 190 }
        ]
      }
    ]
    const next = await h.refresh()
    assert.equal(next.seats[0].state, 'working')
    assert.equal(next.seats[0].stateSince, 190)
    data.list = { bots: [{ ...lead, paused: true }] }
    h.events.get('workspace.created')!({})
    assert.equal((await h.refresh()).seats[0].state, 'paused')
  } finally {
    deactivate()
  }
})

test('D2 新派工快于 Host 时预览帧仍有终端、项目和选中项', async () => {
  const { read, data } = scenario()
  data.work = { items: [] }
  const slow = gate(),
    entered = gate()
  const h = await harness(
    async <T>(args: string[]) => {
      if (args[1] === 'worker-show') entered.release()
      return read<T>(args)
    },
    [space]
  )
  try {
    await h.refresh()
    await h.events.get('setView')!({ selected: 'agent:T' })
    h.host.delay = slow.wait
    data.work = { items: [job] }
    const index = h.posts.length
    const pending = h.refresh()
    await entered.wait
    assert.equal(h.posts.length > index, true)
    slow.release()
    await pending
    assert.equal(h.posts.length > index + 1, true)
    for (const frame of h.posts.slice(index)) {
      assert.equal(frame.selected, 'agent:T')
      assert.equal(frame.seats.find((s) => s.id === 'agent:T')?.project, 'project')
    }
  } finally {
    slow.release()
    deactivate()
  }
})

test('D3 冷启动完工时间查找失败不写 startedAt，下一轮恢复长任务留座', async () => {
  for (const method of ['worker-show', 'task-list']) {
    const { read, data } = scenario()
    data.work = { items: [{ ...job, state: 'completed' }] }
    const good = data[method]
    data[method] = undefined
    const source = botSource(read)
    let saved: Record<string, number> = {}
    const store = async (value: Record<string, number>) => {
      saved = value
    }
    assert.equal((await source.list(15, store)).degraded, true)
    assert.equal(saved.w, undefined)
    data[method] = good
    const recovered = await source.list(15, store)
    assert.equal(recovered.degraded, false)
    assert.equal(recovered.seats[1].state, 'completed')
    assert.equal(saved.w > 1, true)
  }
})

test('D4 会话查询失败不缓存空列表，恢复后命中缓存，失效后重查', async () => {
  const { read, data, calls } = scenario()
  const source = botSource(read)
  data.chats = undefined
  data.item = {
    items: [
      { status: 'needs_you', title: 'x' },
      { status: 'needs_you', title: 'y', updatedAt: 42 }
    ]
  }
  const failed = await source.list(15, save)
  assert.equal(failed.degraded, true)
  assert.equal(failed.seats[0].waitingSince, 42)
  data.chats = { chats: [{ id: 'x', title: 'Home', home: true }] }
  assert.equal((await source.list(15, save)).seats[0].chat?.id, 'x')
  await source.list(15, save)
  source.invalidate()
  data.chats = { chats: [{ id: 'y', title: 'Home', home: true }] }
  assert.equal((await source.list(15, save)).seats[0].chat?.id, 'y')
  assert.equal(calls.filter((a) => a[1] === 'chats').length, 3)
})

test('D6 停用释放 11 个注册项，阻断在途请求的写入、推送与后续 CLI', async () => {
  const { read, data, calls } = scenario()
  const slow = gate()
  data.work = slow.wait.then(() => ({ items: [job, { ...job, dispatchId: 'old', state: 'completed' }] }))
  const entered = gate()
  const h = await harness(
    async <T>(args: string[]) => {
      if (args[1] === 'work') entered.release()
      return read<T>(args)
    },
    [space]
  )
  const pending = h.refresh()
  await entered.wait
  assert.equal(h.events.size, 11)
  deactivate()
  assert.equal(h.events.size, 0)
  const count = calls.length
  slow.release()
  await pending
  assert.equal(calls.length, count)
  assert.deepEqual(h.posts, [])
  assert.deepEqual(h.writes, [])
})

test('D6/D10 降级保留终端和派工游标，重复动作仅推送一次，宿主拒绝返回 false', async () => {
  const { read, data, calls } = scenario()
  const h = await harness(read, [{ ...space, status: { state: 'inactive', terminalCount: 0 } }])
  try {
    h.events.get('agent.status.changed')!({ terminalId: 'T', state: 'working', receivedAt: 101 })
    await h.refresh()
    const before = h.posts.length
    for (let i = 0; i < 5; i++)
      for (const hook of ['before', 'after'])
        h.events.get('agent.tool.' + hook)!({ terminalId: 'T', tool: 'Read' })
    assert.equal(h.posts.length - before, 1)
    h.host.offline = true
    data.work = undefined
    await h.refresh()
    h.host.offline = false
    data.work = { items: [job] }
    const restored = await h.refresh()
    assert.equal(restored.seats.find((s) => s.id === 'agent:T')?.action, 'reading')
    assert.equal(
      calls
        .filter((a) => a[1] === 'worker-read')
        .at(-1)
        ?.at(-1),
      'next'
    )
    for (const id of ['b', 'agent:T'])
      for (const terminal of [true, false])
        assert.equal(await h.events.get('focusTarget')!({ id, terminal }), false)
  } finally {
    deactivate()
  }
})

test('D8 父事项角色仅由首行补充，隐私字段不进入缓存和面板', async () => {
  const raw = {
    ...detail,
    summary: '测试首行',
    observation: { agentWait: 'private' },
    settings: { runtime: { model: 'x', prompt: 'private' } }
  }
  assert.equal(JSON.stringify(projectDetail(raw)).includes('private'), false)
  assert.equal(projectDetail(raw).specialty, '测试')
  for (const role of ['评审', '复审', '测试', '调研']) {
    const { read, data, calls } = scenario()
    data.brief = { preamble: 'preamble\n=== TASK ===\n交付物：' + role + '专用 private\n其他评审内容' }
    const source = botSource(read)
    await source.list(15, save)
    const result = await source.list(15, save)
    assert.equal(identity(result.seats[1]), role)
    assert.equal(identity({ ...result.seats[1], title: '验收任务' }), '测试')
    assert.equal(JSON.stringify(result).includes('private'), false)
    assert.equal(calls.filter((a) => a[1] === 'brief').length, 1)
  }
})

test('D3 只有成功查到任务但缺少完成时间才允许按开始时间估算', async () => {
  const { data, read } = scenario()
  data.work = { items: [{ ...job, state: 'failed' }] }
  data['task-list'] = { tasks: [] }
  const source = botSource(read)
  const writes: Record<string, number>[] = []
  const record = async (t: Record<string, number>) => {
    writes.push(t)
  }
  assert.equal((await source.list(15, record)).degraded, true)
  assert.equal(writes.length, 0)
  data['task-list'] = { tasks: [{ id: 'task' }] }
  assert.equal((await source.list(15, record)).degraded, false)
  assert.equal(writes[0].w, job.startedAt)
})

test('D6 单个 agents.list 暂时失败后恢复终端的状态与工具动作', async () => {
  const { read } = scenario()
  const h = await harness(read, [space])
  try {
    await h.refresh()
    h.events.get('agent.status.changed')!({ terminalId: 'T', state: 'blocked', receivedAt: 200 })
    h.events.get('agent.tool.before')!({ terminalId: 'T', tool: 'Edit' })
    h.host.spaces = [
      {
        ...space,
        get agents(): Space['agents'] {
          throw Error('partial')
        }
      }
    ]
    assert.equal((await h.refresh()).warning, 'Host')
    h.host.spaces = [space]
    const restored = (await h.refresh()).seats.find((s) => s.id === 'agent:T')
    assert.equal(restored?.state, 'blocked')
    assert.equal(restored?.action, 'coding')
  } finally {
    deactivate()
  }
})

test('完整快照单帧漏派工或终端时保座，预览与降级不计入二次确认', async () => {
  const { read, data } = scenario()
  data['worker-show'] = { ...detail, workspace: 'key::/project' }
  const h = await harness(read, [space])
  try {
    const ids = async () => (await h.refresh()).seats.map((s) => s.id).sort()
    const initial = await ids()
    assert.deepEqual(initial, ['agent:T', 'b', 'w'])
    data.work = { items: [] }
    h.host.spaces = []
    assert.deepEqual(await ids(), initial)
    data.work = { items: [job] }
    h.host.spaces = [space]
    const start = h.posts.length
    assert.deepEqual(await ids(), initial)
    for (const p of h.posts.slice(start))
      assert.equal(p.seats.find((s) => s.id === 'w')?.project, 'project')
    data.work = undefined
    assert.deepEqual(await ids(), initial)
    data.work = { items: [] }
    assert.deepEqual(await ids(), initial)
    assert.deepEqual(await ids(), ['agent:T', 'b'])
  } finally {
    deactivate()
  }
})

test('真实终端失去 terminalId 后同 session 仍是一个稳定成员', async () => {
  const { read, data } = scenario()
  data.work = { items: [] }
  const h = await harness(read, [{ ...space, agents: [{ ...terminal, sessionId: 'S' }] }])
  try {
    await h.refresh()
    h.host.spaces = [
      {
        ...space,
        agents: [
          { ...terminal, terminalId: null, sessionId: 'S', state: 'done', stateStartedAt: Date.now() }
        ]
      }
    ]
    for (let i = 0; i < 3; i++)
      assert.deepEqual(
        (await h.refresh()).seats.map((s) => s.id),
        ['b', 'agent:T']
      )
  } finally {
    deactivate()
  }
})

test('工作区目录单帧缺行不改变仍在跑的 Worker 房间分组', async () => {
  const { read, data } = scenario()
  data['worker-show'] = { ...detail, workspace: 'key::/project' }
  const h = await harness(read, [{ ...space, project: 'repository', projectId: 'stable-id' }])
  try {
    const seat = async () => (await h.refresh()).seats.find((s) => s.id === 'w')!
    const initial = await seat()
    assert.equal(initial.projectId, 'stable-id')
    h.host.spaces = []
    const partial = await seat()
    assert.equal(partial.projectId, initial.projectId)
    assert.equal(partial.project, 'repository')
  } finally {
    deactivate()
  }
})

function assertNoDeparture(frames: Studio[]) {
  const motion = transitions()
  frames.forEach((frame, index) => {
    assert.deepEqual(frame.departed, [])
    motion.project(frame, undefined, '', false, index * 10, 3, 164)
    assert.equal([...motion.effects.values()].some((fx) => fx.kind === 'depart'), false)
  })
}

test('worker-show 先于延迟的空 Host 快照认领终端，逐帧无离场', async () => {
  const { read, data } = scenario()
  data.work = { items: [] }
  const slow = gate()
  const h = await harness(read, [space])
  let pending: Promise<Studio> | undefined
  try {
    const first = await h.refresh()
    const agent = first.seats.find((s) => s.id === 'agent:T')
    assert.equal(agent?.terminalId, 'T')
    assert.equal(agent?.sessionId, undefined)

    h.host.delay = slow.wait
    h.host.spaces = []
    data.work = { items: [job] }
    data['worker-show'] = {
      ...detail,
      workspace: 'key::/project',
      terminal: 'T',
      terminalState: 'active'
    }
    const index = h.posts.length
    pending = h.refresh()
    // 推进一个事件循环，排空 CLI Promise 链。Host 由独立闸门控制，仍未返回。
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    const preview = h.posts.slice(index).find((frame) =>
      frame.seats.some((s) => s.id === 'w' && s.terminalId === 'T')
    )
    assert.equal(!!preview, true)
    assert.equal(preview!.seats.some((s) => s.id === 'agent:T'), false)

    slow.release()
    const final = await pending
    assert.equal(final.seats.find((s) => s.id === 'w')?.project, 'project')
    assert.equal(final.seats.some((s) => s.id === 'agent:T'), false)
    assertNoDeparture(h.posts)
  } finally {
    slow.release()
    deactivate()
    await pending
  }
})

test('Host 先返回无终端的临时成员，派工补齐路径并合并回声后逐帧无离场', async () => {
  const { read, data } = scenario()
  data.work = { items: [] }
  const activeSpace: Space = {
    ...space,
    status: { state: 'active', terminalCount: 1 },
    agents: [{ terminalId: null, agent: 'codex', state: 'working', stateStartedAt: 100, title: '临时会话' }]
  }
  const h = await harness(read, [activeSpace])
  try {
    const first = await h.refresh()
    const agent = first.seats.find((s) => s.id === 'agent:host:0')
    assert.equal(agent?.title, '临时会话')
    assert.equal(agent?.terminalId, undefined)
    assert.equal(agent?.sessionId, undefined)

    data.work = { items: [job] }
    data['worker-show'] = { ...detail, workspace: 'key::/project' }
    const index = h.posts.length
    const final = await h.refresh()
    const preview = h.posts[index]
    assert.equal(preview.seats.some((s) => s.id === 'agent:host:0'), true)
    assert.equal(preview.seats.find((s) => s.id === 'w')?.path, undefined)
    const worker = final.seats.find((s) => s.id === 'w')
    assert.equal(worker?.path, activeSpace.path)
    assert.equal(worker?.title, job.title)
    assert.equal(final.seats.some((s) => s.id === 'agent:host:0'), false)
    assertNoDeparture(h.posts)
  } finally {
    deactivate()
  }
})

function assertOneDeparture(frames: Studio[]) {
  assert.deepEqual(frames.flatMap((frame) => frame.departed ?? []), ['w'])
  const motion = transitions()
  let start: number | undefined
  frames.forEach((frame, index) => {
    const now = index * 100
    motion.project(frame, undefined, '', false, now, 3, 164)
    if (frame.departed?.includes('w')) {
      start = now
      const effect = motion.effects.get('w')
      assert.equal(effect?.kind, 'depart')
      const beam = beamFrame(effect!, now + 600)
      assert.equal(beam.crew, false)
      assert.equal(beam.rise > 0 && beam.opacity > 0, true)
      const cart = beamFrame(effect!, now + 1200)
      assert.equal(cart.crew, true)
      assert.equal(cart.opacity, 0)
    }
    if (start !== undefined) assert.equal(motion.effects.get('w')?.start, start)
  })
  const fx = motion.effects.get('w')
  if (fx?.kind !== 'depart') throw Error('离场动画缺失')
  const last = frames.at(-1)!
  const end = fx.start + fx.duration
  const view = motion.project(last, undefined, '', false, end, 3, 164)
  assert.equal(view.current.members.some((s) => s.id === 'w'), false)
  motion.project(last, undefined, '', false, end + 100, 3, 164)
  assert.equal(motion.effects.size, 0)
}

test('真实留座到期后仅确认一次离座，Panel 逐帧播放光束和推车', async () => {
  const { read, data } = scenario()
  const realNow = Date.now
  let now = realNow()
  Date.now = () => now
  try {
    data['worker-show'] = { ...detail, workspace: 'key::/project' }
    const h = await harness(read, [space])
    await h.refresh()
    data.work = { items: [{ ...job, state: 'completed' }] }
    const retained = await h.refresh()
    const worker = retained.seats.find((s) => s.id === 'w')
    assert.equal(worker?.state, 'completed')

    now = worker!.finished! + 15 * 60000 - 1
    assert.equal((await h.refresh()).seats.some((s) => s.id === 'w'), true)
    now += 2
    const preview = (await h.events.get('getState')!()) as Studio
    assert.deepEqual(preview.departed, [])
    assert.equal(preview.seats.some((s) => s.id === 'w'), true)
    const expired = await h.refresh()
    assert.deepEqual(expired.departed, ['w'])
    assert.deepEqual((await h.refresh()).departed, [])
    assertOneDeparture(h.posts)
  } finally {
    deactivate()
    Date.now = realNow
  }
})

test('Worker 连续两轮完整缺失后仅确认一次离座，预览和降级无离场信号', async () => {
  const { read, data } = scenario()
  data['worker-show'] = { ...detail, workspace: 'key::/project' }
  const h = await harness(read, [space])
  try {
    await h.refresh()
    data.work = undefined
    const degraded = await h.refresh()
    assert.equal(degraded.warning, 'Bot CLI')
    assert.deepEqual(degraded.departed, [])
    data.work = { items: [job] }
    await h.refresh()
    const start = h.posts.length - 1

    data.work = { items: [] }
    const miss1 = await h.refresh()
    assert.equal(miss1.seats.some((s) => s.id === 'w'), true)
    assert.deepEqual(miss1.departed, [])

    // 新派工触发真实预览，但旧工位须保留到第二轮的完整终帧。
    const nextJob = { ...job, dispatchId: 'replacement' }
    data.work = { items: [nextJob] }
    const index = h.posts.length
    const miss2 = await h.refresh()
    const previews = h.posts.slice(index, -1)
    assert.equal(previews.length > 0, true)
    for (const frame of previews) {
      assert.deepEqual(frame.departed, [])
      assert.equal(frame.seats.some((s) => s.id === 'w'), true)
    }
    assert.deepEqual(miss2.departed, ['w'])
    assert.deepEqual((await h.refresh()).departed, [])
    assertOneDeparture(h.posts.slice(start))
  } finally {
    deactivate()
  }
})

test('生产快照 revision 跨项目选择、刷新和事件推送严格递增，刷新响应复用推送快照', async () => {
  const { read } = scenario()
  const h = await harness(read, [space])
  try {
    const first = await h.refresh()
    assert.equal(first, h.posts.at(-1))
    const selected = (await h.events.get('setView')!({ selected: 'host' })) as Studio
    assert.equal(selected.selected, 'host')
    assert.equal(selected, h.posts.at(-1))
    const cleared = (await h.events.get('setView')!({})) as Studio
    assert.equal(cleared.selected, undefined)
    assert.equal(cleared, h.posts.at(-1))
    const split = h.posts.length
    const readback = (await h.events.get('getState')!()) as Studio
    h.events.get('agent.status.changed')!({ terminalId: 'T', state: 'blocked', receivedAt: 200 })
    assert.equal(await h.refresh(), h.posts.at(-1))
    let previous = -1
    for (const frame of [...h.posts.slice(0, split), readback, ...h.posts.slice(split)]) {
      assert.equal(Number.isSafeInteger(frame.revision), true)
      assert.equal(frame.revision! > previous, true)
      previous = frame.revision!
    }
  } finally {
    deactivate()
  }
})

test('CLI 错误日志脱敏且连续轮次去重，恢复后复报，正常轮次零冗余日志', async () => {
  const proc = (await import('node:process' as string)) as { env: Record<string, string | undefined> }
  const previousCli = proc.env.ORCA_CLI_COMMAND
  const missingCli = '/fictional/missing/alex/orca-cli'
  const logs: string[] = []
  const events = new Map<string, (event?: unknown) => unknown>()
  const on = (name: string, fn: (event?: unknown) => unknown) => {
    events.set(name, fn)
    return {
      dispose() {
        events.delete(name)
      }
    }
  }
  try {
    proc.env.ORCA_CLI_COMMAND = missingCli
    await start({
      log: (line: string) => logs.push(line),
      panels: { handle: on, post: () => {} },
      settings: { get: async () => ({}), onDidChange: (fn: () => void) => on('settings', fn) },
      storage: { get: async () => null, set: async () => {} },
      events: { on },
      hooks: { on },
      host: {
        async call(name: string) {
          if (name === 'workspace.list') return { workspaces: [] }
          if (name === 'agents.list') return { agents: [] }
          throw Error('refused')
        }
      }
    } as unknown as OrcaWorkerApi)
    const refresh = () => events.get('refresh')!() as Promise<Studio>
    const round1 = await refresh()
    assert.equal(round1.warning, 'Bot CLI')
    assert.equal(logs.length, 1)
    assert.match(logs[0], /^bot list code=ENOENT \d+ms 0B$/)
    assert.equal(logs[0].includes(missingCli), false)
    assert.equal(logs[0].includes('alex'), false)

    // 连续第二轮相同 ENOENT 不重复输出日志
    const round2 = await refresh()
    assert.equal(round2.warning, 'Bot CLI')
    assert.equal(logs.length, 1)
  } finally {
    deactivate()
    if (previousCli === undefined) delete proc.env.ORCA_CLI_COMMAND
    else proc.env.ORCA_CLI_COMMAND = previousCli
  }

  // 验证恢复后复报、正常轮次零冗余、以及局部降级与整轮异常区分
  const mockLogs: string[] = []
  let failList = false
  let failWork = false
  let throwPost = false
  const read: ReadCli = async <T>(args: string[]) => {
    if (args[1] === 'list') return (failList ? undefined : { bots: [lead] }) as T
    if (args[1] === 'work') return (failWork ? undefined : { items: [] }) as T
    if (args[1] === 'item') return { items: [] } as T
    if (args[1] === 'chats') return { chats: [] } as T
    return undefined
  }
  const mockEvents = new Map<string, (event?: unknown) => unknown>()
  const mockOn = (name: string, fn: (event?: unknown) => unknown) => {
    mockEvents.set(name, fn)
    return {
      dispose() {
        mockEvents.delete(name)
      }
    }
  }
  await start(
    {
      log: (line: string) => mockLogs.push(line),
      panels: {
        handle: mockOn,
        post: () => {
          if (throwPost) throw Error('post_boom')
        }
      },
      settings: { get: async () => ({}), onDidChange: (fn: () => void) => mockOn('settings', fn) },
      storage: { get: async () => null, set: async () => {} },
      events: { on: mockOn },
      hooks: { on: mockOn },
      host: {
        async call(name: string) {
          if (name === 'workspace.list') return { workspaces: [] }
          if (name === 'agents.list') return { agents: [] }
          throw Error('refused')
        }
      }
    } as unknown as OrcaWorkerApi,
    read
  )
  const originalNow = Date.now
  let now = originalNow()
  Date.now = () => now
  try {
    const refresh = () => mockEvents.get('refresh')!() as Promise<Studio>
    // 正常轮次零冗余日志
    assert.equal((await refresh()).warning, undefined)
    assert.deepEqual(mockLogs, [])

    // 连续两轮失败仅报 1 条，恢复后再次失败会重新上报 1 条
    failList = true
    now += 31000
    assert.equal((await refresh()).warning, 'Bot CLI')
    now += 31000
    assert.equal((await refresh()).warning, 'Bot CLI')
    assert.equal(mockLogs.length, 1)
    assert.match(mockLogs[0], /^bot list code=UNAVAILABLE \d+ms 0B$/)

    failList = false
    now += 31000
    assert.equal((await refresh()).warning, undefined)
    assert.equal(mockLogs.length, 1)

    failList = true
    now += 31000
    assert.equal((await refresh()).warning, 'Bot CLI')
    assert.equal(mockLogs.length, 2)
    assert.match(mockLogs[1], /^bot list code=UNAVAILABLE \d+ms 0B$/)

    // 恢复 list 后仅单项 work 失败（局部降级），与整轮异常（COLLECTION_FAILED）清晰区分
    failList = false
    failWork = true
    now += 31000
    const partial = await refresh()
    assert.equal(partial.warning, 'Bot CLI')
    assert.equal(partial.seats.length, 1)
    assert.match(mockLogs[2], /^bot work list code=UNAVAILABLE \d+ms 0B$/)

    failWork = false
    throwPost = true
    now += 31000
    await assert.rejects(() => refresh())
    assert.match(mockLogs[3], /^refresh code=REFRESH_FAILED \d+ms 0B$/)
  } finally {
    Date.now = originalNow
    deactivate()
  }
})
