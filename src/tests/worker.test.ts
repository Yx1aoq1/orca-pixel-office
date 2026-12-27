import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { focusMessage, reminders } from '../panel/presentation'
import { cli, cliCategory, resolveCli, type ReadCli } from '../worker/cli'
import { botSource } from '../worker/bots'
import * as main from '../worker'

test('CLI 不可用时保留 Host 能力', async () => {
  assert.equal(await cli([], '/missing/fictional-host-cli'), undefined)
  const source = botSource(async () => undefined)
  assert.deepEqual(await source.list(15, async () => {}), { seats: [], degraded: true })
})

test('面板保持现场数据、只接受项目选择，工具钩子继续放行', async () => {
  const read: ReadCli = async <T>(args: string[]) => {
    assert.deepEqual(args[0], 'bot')
    return ({
      list: { bots: [{ id: 'lighthouse', name: '纸鸢灯塔员', agent: 'codex' }] },
      chats: { chats: [] },
      item: { items: [] },
      work: { items: [] }
    } as Record<string, unknown>)[args[1]] as T
  }
  const worker = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
    { host: mockHost() }
  )
  try {
    const initial = await worker.request('getState')
    assert.deepEqual(initial.seats.map((seat) => seat.id), ['lighthouse'])
    const selected = await worker.request('setView', { selected: 'lantern-lab' })
    assert.equal(selected.selected, 'lantern-lab')
    assert.deepEqual(selected.seats, initial.seats)
    // 模拟旧面板发来的额外字段，确认它无法再切换数据源。
    const legacyInput = { selected: 'orbit-notes', mode: 'demo' }
    const legacy = await worker.request('setView', legacyInput)
    assert.equal(legacy.selected, 'orbit-notes')
    assert.deepEqual(legacy.seats, initial.seats)
    const cleared = await worker.request('setView', {})
    assert.equal(cleared.selected, undefined)
    for (const snapshot of [initial, selected, legacy, cleared, await worker.request('refresh')]) {
      assert.equal(Object.hasOwn(snapshot, 'mode'), false)
      assert.deepEqual(snapshot.seats, initial.seats)
    }
    assert.equal(await worker.request('focusTarget', { id: 'missing', terminal: false }), false)
    for (const hook of ['agent.tool.before', 'agent.tool.after'] as const) {
      const decision = await worker.hooks.fire(hook, {
        workspaceId: null,
        agent: 'codex',
        tool: 'Write',
        terminalId: 't',
        input: {}
      })
      assert.equal(decision.kind, 'continue')
    }
    assert.deepEqual(worker.logs, [])
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('Host 独立工作、状态事件、工具动作与 Agent 终端聚焦', async () => {
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'w',
            hostId: 'local',
            kind: 'worktree',
            name: 'project',
            branch: 'main',
            path: '/project'
          }
        ],
        truncated: false
      },
      'agents.list': {
        agents: [{ terminalId: 'T', agent: 'codex', title: 'task', state: 'working', stateStartedAt: 1 }]
      },
      'workspace.open': { opened: true },
      'terminal.focus': { focused: true }
    }
  })
  const worker = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, async () => undefined) },
    { host }
  )
  try {
    const result = await worker.request('refresh')
    assert.deepEqual(worker.refusals, [])
    assert.equal(result.warning, 'Bot CLI')
    assert.equal(result.seats[0].role, 'Agent')
    await worker.hooks.fire('agent.tool.before', {
      workspaceId: 'w',
      agent: 'codex',
      tool: 'Edit',
      terminalId: 'T',
      input: {}
    })
    assert.equal((await worker.request('getState')).seats[0].action, 'coding')
    await worker.emit('agent.status.changed', {
      terminalId: 'T',
      workspaceId: 'w',
      paneKey: 'p',
      state: 'blocked',
      receivedAt: 10
    })
    assert.equal((await worker.request('getState')).seats[0].state, 'blocked')
    const stale = await worker.request('refresh')
    assert.equal(stale.seats[0].action, 'coding')
    assert.equal(stale.seats[0].state, 'blocked')
    await worker.emit('agent.status.changed', {
      terminalId: 'T',
      workspaceId: 'w',
      paneKey: 'p',
      state: 'working',
      receivedAt: 5
    })
    assert.equal((await worker.request('getState')).seats[0].state, 'blocked')
    for (const terminal of [false, true])
      assert.equal(await worker.request('focusTarget', { id: 'agent:T', terminal }), true)
    assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 'T' }, { terminalId: 'T' }])
    assert.deepEqual(host.callsOf('workspace.open'), [])
    assert.equal(await worker.request('focusTarget', { id: 'invalid', terminal: true }), false)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('待拍板 Bot 打开对应文件夹，反馈区分成功和目标失效', async () => {
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'folder:abc',
            name: '月兔领航员',
            kind: 'folder',
            path: '/home/.orca/bots/bot',
            branch: null,
            hostId: null
          }
        ],
        truncated: false
      },
      'agents.list': { agents: [] },
      'workspace.open': { opened: true }
    }
  })
  const read: ReadCli = async <T>(args: string[]) =>
    (args[1] === 'list'
      ? { bots: [{ id: 'lead', name: '月兔领航员', agent: 'codex' }] }
      : { items: args[1] === 'item' ? [{ status: 'needs_you', title: '确认', updatedAt: 1 }] : [] }) as T
  const worker = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
    { host }
  )
  try {
    const { seats } = await worker.request('refresh')
    assert.equal(reminders(seats)[0].seat.workspaceId, 'folder:abc')
    assert.equal(await worker.request('focusTarget', { id: 'lead', terminal: false }), true)
    assert.equal(host.callsOf('workspace.open').length, 1)
    assert.equal(focusMessage(true, false), '已跳转')
    assert.equal(focusMessage(false, true), '终端不可用，请刷新')
  } finally {
    await worker.deactivate()
  }
})

test('Bot 工位优先主聊天，待拍板事项精确打开对应聊天，派工打开自身工作区', async () => {
  const opens: string[][] = []
  let fail = false
  const read: ReadCli = async <T>(args: string[]) => {
    if (args[2] === 'open') {
      opens.push(args)
      return fail ? undefined : ({ ok: true } as T)
    }
    const results: Record<string, unknown> = {
      list: { bots: [{ name: '主管', id: 'lead', agent: 'codex' }] },
      chats: {
        chats: [
          { id: 'home', title: 'Home', home: true },
          { id: 'recent', title: '项目', lastActivityAt: 999, lastSaid: 'private' }
        ]
      },
      item: {
        items: [
          {
            uid: 'item',
            status: 'needs_you',
            title: '审批',
            updatedAt: 5,
            chat: { id: 'specific', title: '待办' },
            links: [{ kind: 'dispatch', ref: 'w' }]
          }
        ]
      },
      work: {
        items: ['w', 'x', 'missing'].map((dispatchId) => ({
          dispatchId,
          state: 'working',
          agent: 'codex',
          title: 'task',
          workspace: 'main',
          startedAt: 1,
          source: { title: 'Home' }
        }))
      },
      'worker-show': args[3] === 'missing' ? {} : { workspace: 'project:' + args[3] },
      'worker-read': {}
    }
    return results[args[1]] as T
  }
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'folder:b',
            kind: 'folder',
            hostId: null,
            name: '主管',
            branch: null,
            path: '/home/.orca/bots/bot'
          },
          ...['w', 'x'].map((id) => ({
            id: 'project:' + id,
            kind: 'worktree',
            hostId: 'local',
            name: '项目 ' + id,
            branch: 'main',
            path: '/projects/' + id
          }))
        ],
        truncated: false
      },
      'agents.list': { agents: [] },
      'workspace.open': { opened: true }
    }
  })
  const worker = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
    { host }
  )
  try {
    const state = await worker.request('refresh')
    assert.equal(JSON.stringify(state).includes('private'), false)
    for (const [id, itemId, target] of [
      ['lead', '', 'home'],
      ['lead', 'item', 'specific']
    ]) {
      assert.equal(
        await worker.request('focusTarget', {
          id,
          chat: true,
          terminal: false,
          ...(itemId ? { itemId } : {})
        }),
        'chat'
      )
      assert.deepEqual(opens.at(-1), [
        'bot',
        'chats',
        'open',
        '--chat',
        target,
        '--bot',
        '主管',
        '--focus'
      ])
    }
    fail = true
    assert.equal(
      await worker.request('focusTarget', { id: 'lead', chat: true, terminal: false, itemId: 'item' }),
      true
    )
    assert.deepEqual(host.callsOf('workspace.open'), [{ workspaceId: 'folder:b' }])
    assert.equal(await worker.request('focusTarget', { id: 'w', chat: false, terminal: false }), true)
    // 旧面板传来 chat 标记也应打开 Worker 自己的工作区。
    assert.equal(await worker.request('focusTarget', { id: 'x', chat: true, terminal: false }), true)
    host.respond('workspace.open', { opened: false })
    assert.equal(await worker.request('focusTarget', { id: 'x', chat: false, terminal: false }), false)
    const missing = state.seats.find((seat) => seat.id === 'missing')
    assert.equal(missing?.role, 'Worker')
    assert.equal(missing?.workspaceId, undefined)
    assert.equal(await worker.request('focusTarget', { id: 'missing', chat: false, terminal: false }), false)
    assert.deepEqual(host.callsOf('workspace.open'), [
      { workspaceId: 'folder:b' },
      { workspaceId: 'project:w' },
      { workspaceId: 'project:x' },
      { workspaceId: 'project:x' }
    ])
    assert.deepEqual(host.callsOf('terminal.focus'), [])
    assert.deepEqual(host.callsOf('commands.run'), [])
    assert.equal(opens.length, 3)
  } finally {
    await worker.deactivate()
  }
})

test('带真实 PTY 的派工先聚焦终端，聚焦失败后打开自身工作区', async () => {
  const read: ReadCli = async <T>(args: string[]) => ({
    list: { bots: [{ id: 'lead', name: '主管', agent: 'codex' }] },
    chats: { chats: [{ id: 'home', title: 'Home', home: true }] },
    item: { items: [] },
    work: {
      items: [
        {
          dispatchId: 'pty-worker',
          state: 'working',
          agent: 'codex',
          title: '派工任务',
          startedAt: 1,
          workspace: 'main'
        }
      ]
    },
    'worker-show': { terminal: 'term-pty', terminalState: 'active', workspace: 'project:pty' },
    'worker-read': {}
  } as Record<string, unknown>)[args[1]] as T
  const host = mockHost({
    results: {
      'workspace.list': {
        workspaces: [
          { id: 'project:pty', kind: 'worktree', hostId: 'local', name: 'PTY 项目', branch: 'main', path: '/pty' }
        ],
        truncated: false
      },
      'agents.list': {
        agents: [{ terminalId: 'term-pty', agent: 'codex', title: '派工任务', state: 'working', stateStartedAt: 1 }]
      },
      'terminal.focus': { focused: true },
      'workspace.open': { opened: true }
    }
  })
  const worker = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
    { host }
  )
  try {
    await worker.request('refresh')
    const target = { id: 'pty-worker', chat: false, terminal: true }
    const start = host.calls.length
    const focus = { method: 'terminal.focus', params: { terminalId: 'term-pty' } }
    const open = { method: 'workspace.open', params: { workspaceId: 'project:pty' } }
    assert.equal(await worker.request('focusTarget', target), true)
    assert.deepEqual(host.calls.slice(start), [focus])
    host.respond('terminal.focus', { focused: false })
    assert.equal(await worker.request('focusTarget', target), true)
    assert.deepEqual(host.calls.slice(start), [focus, focus, open])
  } finally {
    await worker.deactivate()
  }
})

test('待办缺少会话与文件夹时回退到任务视图', async () => {
  const read: ReadCli = async <T>(args: string[]) =>
    (args[1] === 'list'
      ? { bots: [{ id: 'lead', name: '主管', agent: 'codex' }] }
      : {
          items:
            args[1] === 'item' ? [{ uid: 'I', title: '审批', status: 'needs_you', updatedAt: 1 }] : []
        }) as T
  const host = mockHost({
    results: { 'workspace.list': { workspaces: [], truncated: false }, 'commands.run': { ran: true } }
  })
  const w = await mountWorker(
    { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
    { host }
  )
  try {
    await w.request('refresh')
    assert.equal(await w.request('focusTarget', { id: 'lead', terminal: false, itemId: 'I' }), 'tasks')
    assert.equal(host.callsOf('commands.run').length, 1)
    assert.equal(await w.request('focusTarget', { id: 'lead', terminal: false, chat: true }), 'tasks')
    assert.equal(host.callsOf('commands.run').length, 2)
  } finally {
    await w.deactivate()
  }
})

for (const { label, chats, expected } of [
  {
    label: 'Bot 没有主聊天时直达最近会话',
    chats: [
      { id: 'old', title: '旧会话', lastActivityAt: 1 },
      { id: 'recent', title: '最近会话', lastActivityAt: 999 }
    ],
    expected: 'recent'
  },
  {
    label: 'Bot 没有主聊天且会话缺省活跃状态和更新时间时仍可打开未关闭会话',
    chats: [
      { id: 'closed', title: '已关闭会话', closed: true },
      { id: 'available', title: '未关闭会话' }
    ],
    expected: 'available'
  }
]) {
  test(label, async () => {
    const openedChats: string[][] = []
    const read: ReadCli = async <T>(args: string[]) => {
      if (args[2] === 'open') {
        openedChats.push(args)
        return { ok: true } as T
      }
      const responses: Record<string, unknown> = {
        list: { bots: [{ id: 'lead', name: '主管', agent: 'codex' }] },
        chats: { chats },
        item: { items: [] },
        work: { items: [] }
      }
      return responses[args[1]] as T
    }
    const host = mockHost({
      results: {
        'workspace.list': { workspaces: [], truncated: false },
        'agents.list': { agents: [] },
        'commands.run': { ran: true }
      }
    })
    const worker = await mountWorker(
      { deactivate: main.deactivate, default: (orca) => main.start(orca, read) },
      { host }
    )
    try {
      await worker.request('refresh')
      const target = { id: 'lead', chat: true, terminal: false }
      assert.equal(await worker.request('focusTarget', target), 'chat')
      assert.deepEqual(openedChats, [
        ['bot', 'chats', 'open', '--chat', expected, '--bot', '主管', '--focus']
      ])
      assert.equal(host.callsOf('commands.run').length, 0)
    } finally {
      await worker.deactivate()
    }
  })
}

test('language 设置变化时 worker 立即推送新语言快照', async () => {
  let fireSettingsChange: (() => unknown) | undefined
  let currentLanguage = 'auto'
  const read: ReadCli = async <T>(args: string[]) =>
    ({
      list: { bots: [{ id: 'lighthouse', name: '纸鸢灯塔员', agent: 'codex' }] },
      chats: { chats: [] },
      item: { items: [] },
      work: { items: [] }
    } as Record<string, unknown>)[args[1]] as T

  const worker = await mountWorker(
    {
      deactivate: main.deactivate,
      default: (orca) =>
        main.start(
          {
            ...orca,
            settings: {
              ...orca.settings,
              get: async () => ({ ...(await orca.settings.get()), language: currentLanguage }),
              onDidChange: (listener) => {
                fireSettingsChange = () => listener({ keys: ['language'] } as never)
                return orca.settings.onDidChange(listener)
              }
            }
          },
          read
        )
    },
    { host: mockHost() }
  )
  try {
    const initial = await worker.request('getState')
    assert.equal(initial.language, 'auto')

    const before = worker.posts.length
    currentLanguage = 'en'
    await fireSettingsChange?.()
    assert.equal(worker.posts.length > before, true)
    assert.equal((worker.posts.at(-1)?.payload as { language?: string })?.language, 'en')

    const mid = worker.posts.length
    currentLanguage = 'zh-CN'
    await fireSettingsChange?.()
    assert.equal(worker.posts.length > mid, true)
    assert.equal((worker.posts.at(-1)?.payload as { language?: string })?.language, 'zh-CN')
  } finally {
    await worker.deactivate()
  }
})

test('resolveCli 按 ORCA_CLI_COMMAND、ORCA_APP_RESOURCES_PATH 与平台候选顺序解析并安全回退', () => {
  assert.equal(
    resolveCli(
      { ORCA_CLI_COMMAND: '  /fictional/custom/orca  ', ORCA_APP_RESOURCES_PATH: '/fictional/app/resources' },
      'darwin',
      () => true
    ),
    '/fictional/custom/orca'
  )
  assert.equal(
    resolveCli(
      { ORCA_CLI_COMMAND: '   ', ORCA_APP_RESOURCES_PATH: '/fictional/app/resources' },
      'linux',
      (file) => file === '/fictional/app/resources/bin/orca'
    ),
    '/fictional/app/resources/bin/orca'
  )
  assert.equal(
    resolveCli(
      { ORCA_APP_RESOURCES_PATH: '/fictional/mac/resources' },
      'darwin',
      (file) => file === '/fictional/mac/resources/bin/orca'
    ),
    '/fictional/mac/resources/bin/orca'
  )
  const winRoot = 'C:\\Fictional\\Orca\\resources'
  assert.equal(
    resolveCli(
      { ORCA_APP_RESOURCES_PATH: winRoot },
      'win32',
      (file) => file === `${winRoot}\\bin\\orca.exe` || file === `${winRoot}\\bin\\orca.cmd`
    ),
    `${winRoot}\\bin\\orca.exe`
  )
  assert.equal(
    resolveCli(
      { ORCA_APP_RESOURCES_PATH: winRoot },
      'win32',
      (file) => file === `${winRoot}\\bin\\orca.cmd` || file === `${winRoot}\\bin\\orca`
    ),
    `${winRoot}\\bin\\orca.cmd`
  )
  assert.equal(
    resolveCli(
      { ORCA_APP_RESOURCES_PATH: winRoot },
      'win32',
      (file) => file === `${winRoot}\\bin\\orca`
    ),
    `${winRoot}\\bin\\orca`
  )
  let checked = false
  assert.equal(
    resolveCli(
      { ORCA_APP_RESOURCES_PATH: 'relative/resources' },
      'darwin',
      () => {
        checked = true
        return true
      }
    ),
    'orca'
  )
  assert.equal(checked, false)
  assert.equal(
    resolveCli({ ORCA_APP_RESOURCES_PATH: 'relative\\resources' }, 'win32', () => true),
    'orca'
  )
  assert.equal(
    resolveCli({ ORCA_APP_RESOURCES_PATH: '/fictional/app/resources' }, 'darwin', () => false),
    'orca'
  )
  assert.equal(resolveCli({}, 'darwin', () => false), 'orca')
})

test('cliCategory 仅返回固定命令类别且不泄露参数或路径', () => {
  const cases: [string[], string][] = [
    [['bot', 'list'], 'bot list'],
    [['bot', 'work', 'list', '--bot', 'secret-bot'], 'bot work list'],
    [['bot', 'item', 'list', '--bot', 'secret-bot'], 'bot item list'],
    [['bot', 'chats', 'open', '--chat', 'chat-999'], 'bot chats open'],
    [['bot', 'chats', '--bot', 'secret-bot'], 'bot chats'],
    [['orchestration', 'worker-show', '--id', 'ctx_secret'], 'orchestration worker-show'],
    [['orchestration', 'worker-read', '--id', 'ctx_secret'], 'orchestration worker-read'],
    [['orchestration', 'task-list', '--run', 'run_secret', '--full'], 'orchestration task-list'],
    [['orchestration', 'brief', '--id', 'ctx_secret'], 'orchestration brief'],
    [['unknown', '/fictional/users/alex/secret', '--token', 'tok_123'], 'cli'],
    [[], 'cli']
  ]
  for (const [args, expected] of cases) {
    const category = cliCategory(args)
    assert.equal(category, expected)
    assert.equal(category.includes('secret'), false)
    assert.equal(category.includes('/'), false)
    assert.equal(category.includes('tok_123'), false)
  }
})

test('Windows .cmd 拒绝含双引号、百分号或换行符的参数', async () => {
  const cp = (await import('node:child_process' as string)) as {
    execFileSync(
      file: string,
      args: string[],
      options: { encoding: 'utf8' }
    ): string
  }
  const proc = (await import('node:process' as string)) as { execPath: string }
  const cliUrl = new URL('../worker/cli.ts', import.meta.url).href
  const script = `
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
    const { cli } = await import(${JSON.stringify(cliUrl)});
    const results = [];
    for (const bad of ['arg"quote', 'arg%TEMP%', 'arg\\nline', 'arg\\rline']) {
      const codes = [];
      const res = await cli(['bot', 'list', bad], 'C:\\\\Fictional\\\\bin\\\\orca.cmd', undefined, (code, bytes) => {
        codes.push([code, bytes]);
      });
      results.push({ res: res ?? null, codes });
    }
    const badPathCodes = [];
    const badPathRes = await cli(['bot', 'list'], 'C:\\\\Fictional"Bad\\\\orca.cmd', undefined, (code, bytes) => {
      badPathCodes.push([code, bytes]);
    });
    results.push({ res: badPathRes ?? null, codes: badPathCodes });
    console.log(JSON.stringify(results));
  `
  const out = cp.execFileSync(proc.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8'
  })
  const parsed = JSON.parse(out) as { res: unknown; codes: [string, number][] }[]
  assert.equal(parsed.length, 5)
  for (const item of parsed) {
    assert.equal(item.res, null)
    assert.deepEqual(item.codes, [['EINVAL', 0]])
  }
})
