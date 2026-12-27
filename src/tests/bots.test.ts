import { assert, test } from 'orca/testing'
import { identity } from '../panel/presentation'
import type { ReadCli } from '../worker/cli'
import { botSource } from '../worker/bots'

test('brief 首个任务段首行有效，缺标记不推断，刷新详情不重复读成功的简报', async () => {
  for (const [preamble, expected] of [
    ['测试前言\n=== TASK ===\n独立评审\n=== TASK ===\n调研', '评审'],
    ['仅测试前言', '开发'],
    ['=== TASK ===\n实现布局\n测试', '开发']
  ]) {
    let shows = 0,
      briefs = 0
    const read: ReadCli = async <T>(args: string[]) => {
      if (args[1] === 'worker-show') shows++
      if (args[1] === 'brief') briefs++
      return {
        list: { bots: [{ name: 'Bot', id: 'b' }] },
        chats: { chats: [] },
        item: { items: [] },
        work: { items: [{ dispatchId: 'w', agent: 'codex', title: '父事项', state: 'working' }] },
        'worker-show': { settings: { configured: { model: 'codex' } } },
        brief: { preamble }
      }[args[1]] as T
    }
    const original = Date.now
    try {
      let time = original()
      Date.now = () => time
      const source = botSource(read)
      for (let i = 0; i < 3; i++) {
        const rows = await source.list(15, async () => {})
        assert.equal(identity(rows.seats[1]), expected)
        time += 31000
      }
      assert.equal(shows, 3)
      assert.equal(briefs, 1)
    } finally {
      Date.now = original
    }
  }
})

test('按派工 ID 缓存运行模型，长任务从完成时间计算留座', async () => {
  let calls = 0
  const read: ReadCli = async <T>(args: string[]) => {
    const name = args.at(-1)
    if (args[1] === 'worker-show') calls++
    const data = {
      list: { bots: ['A', 'B'].map((id) => ({ name: id, id, agent: 'codex' })) },
      work: {
        items: [
          {
            dispatchId: name,
            title: name,
            agent: 'codex',
            workspace: 'main',
            state: name === 'A' ? 'working' : 'completed',
            startedAt: 1
          }
        ]
      },
      item: { items: [{ title: 'review', status: 'needs_you' }] },
      'worker-show': {
        settings: { runtime: { model: 'gpt-6.3-astra', effort: 'high' } },
        activity: 'working',
        runId: 'r',
        taskId: 't'
      },
      'task-list': { tasks: [{ id: 't', completed_at: new Date().toISOString() }] }
    }
    return data[args[1] as keyof typeof data] as T
  }
  const source = botSource(read)
  const save = async () => {}
  await source.list(15, save)
  const { seats } = await source.list(15, save)
  assert.deepEqual(
    seats
      .slice(2)
      .map((s) => [s.owner, s.model, s.effort])
      .sort(),
    [
      ['A', 'gpt-6.3-astra', 'high'],
      ['B', 'gpt-6.3-astra', 'high']
    ]
  )
  assert.deepEqual(seats[0].needs, ['review'])
  assert.equal(calls, 2)
})

test('派工首次推送先于模型响应，Bot 目录缓存可失效', async () => {
  const frames: string[] = []
  let calls = 0
  let entered!: () => void
  const started = new Promise<void>((resolve) => {
    entered = resolve
  })
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const read: ReadCli = async <T>(args: string[]) => {
    if (args[1] === 'list') calls++
    if (args[1] === 'worker-show') {
      entered()
      await gate
    }
    return {
      list: { bots: [{ id: 'lead', agent: 'codex', name: '协调' }] },
      work: {
        items: [{ dispatchId: 'job', agent: 'codex', state: 'working', title: '开发', startedAt: 1 }]
      },
      item: { items: [] },
      'worker-show': { settings: { runtime: { model: 'gpt-6.3-astra' } } }
    }[args[1]] as T
  }
  const source = botSource(read)
  const run = source.list(
    15,
    async () => {},
    (seats) => {
      frames.push(seats[1].model)
    }
  )
  await started
  assert.deepEqual(frames, ['codex'])
  release()
  await run
  assert.deepEqual(frames, ['codex', 'gpt-6.3-astra'])
  await source.list(15, async () => {})
  assert.equal(calls, 1)
  source.invalidate()
  await source.list(15, async () => {})
  assert.equal(calls, 2)
})

test('botSource 冷启动失败返回空并降级，暖失败保留上次常驻 Bot，成功空数组正常清空', async () => {
  let listResult: { bots: { id: string; name: string; agent: string }[] } | undefined = undefined
  const read: ReadCli = async <T>(args: string[]) => {
    if (args[1] === 'list') return listResult as T
    if (args[1] === 'work') return { items: [] } as T
    if (args[1] === 'item') return { items: [] } as T
    if (args[1] === 'chats') return { chats: [] } as T
    return undefined
  }
  const original = Date.now
  try {
    let time = original()
    Date.now = () => time
    const source = botSource(read)

    // 冷启动首次 bot list 失败
    const cold = await source.list(15, async () => {})
    assert.deepEqual(cold, { seats: [], degraded: true })

    // 恢复成功后拿到常驻 Bot 快照
    listResult = {
      bots: [
        { id: 'bot-a', name: '灯塔甲', agent: 'codex' },
        { id: 'bot-b', name: '灯塔乙', agent: 'claude' }
      ]
    }
    const warm = await source.list(15, async () => {})
    assert.equal(warm.degraded, false)
    assert.deepEqual(
      warm.seats.map((s) => s.id),
      ['bot-a', 'bot-b']
    )

    // invalidate 后 bot list 失败，应保留上次常驻 Bot 并标 degraded
    listResult = undefined
    source.invalidate()
    const invalidated = await source.list(15, async () => {})
    assert.equal(invalidated.degraded, true)
    assert.deepEqual(
      invalidated.seats.map((s) => s.id),
      ['bot-a', 'bot-b']
    )

    // TTL 过期后 bot list 仍然失败，继续保留上次常驻 Bot 并标 degraded
    time += 31000
    const expired = await source.list(15, async () => {})
    assert.equal(expired.degraded, true)
    assert.deepEqual(
      expired.seats.map((s) => s.id),
      ['bot-a', 'bot-b']
    )

    // bot list 成功返回空数组时，正常清空所有 Bot 且无降级
    listResult = { bots: [] }
    const cleared = await source.list(15, async () => {})
    assert.deepEqual(cleared, { seats: [], degraded: false })
  } finally {
    Date.now = original
  }
})

test('botSource 单项 Bot 查询失败时标降级并保留其余 Bot 完整数据', async () => {
  const read: ReadCli = async <T>(args: string[]) => {
    const botName = args.at(-1)
    if (args[1] === 'list') {
      return {
        bots: [
          { id: 'bot-a', name: '灯塔甲', agent: 'codex' },
          { id: 'bot-b', name: '灯塔乙', agent: 'claude' }
        ]
      } as T
    }
    if (args[1] === 'work') {
      if (botName === '灯塔甲') return undefined
      return {
        items: [{ dispatchId: 'job-b', title: '巡检', agent: 'claude', state: 'working', startedAt: 1 }]
      } as T
    }
    if (args[1] === 'item') {
      if (botName === '灯塔甲') return undefined
      return { items: [{ title: '待确认', status: 'needs_you', updatedAt: 10 }] } as T
    }
    if (args[1] === 'chats') return { chats: [] } as T
    if (args[1] === 'worker-show') {
      return { settings: { runtime: { model: 'claude-4-sonnet', effort: 'medium' } } } as T
    }
    return undefined
  }
  const source = botSource(read)
  const result = await source.list(15, async () => {})
  assert.equal(result.degraded, true)
  assert.deepEqual(
    result.seats.map((s) => s.id),
    ['bot-a', 'bot-b', 'job-b']
  )
  assert.deepEqual(result.seats[1].needs, ['待确认'])
  assert.equal(result.seats[2].model, 'claude-4-sonnet')
})
