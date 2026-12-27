import { assert, test } from 'orca/testing'
import { avatar, type Seat } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { caption, identity, speech, reminders, urgent, panelTiming } from '../panel/presentation'
import { action } from '../worker/activity'

test('D5 隐藏时停止绘制和轮询，重新可见恢复原周期', () => {
  for (const seats of [studioSeats(0), []]) {
    assert.deepEqual(panelTiming({ seats }, true), { draw: false, delay: 0 })
    assert.deepEqual(panelTiming({ seats }, false), {
      draw: true,
      delay: seats.length ? 2500 : 4000
    })
  }
})

test('精确型号、系列与未知终端', () => {
  assert.deepEqual(
    [
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'claude-haiku',
      'gpt-6.3-astra',
      'gpt-6.2-sol',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-hydrogen',
      'codex',
      'other'
    ].map(avatar),
    ['opus', 'sonnet', 'haiku', 'astra', 'sol', 'neon', 'carbon', 'hydrogen', 'codex', 'terminal']
  )
})

test('铃铛汇总待办、失败和等待，超过一分钟才升级', () => {
  const seats = studioSeats(100000)
  assert.equal(reminders(seats).length, 1)
  const waiting: Seat = { ...seats[1], state: 'blocked', stateSince: 1000 }
  assert.equal(reminders([...seats, waiting]).length, 2)
  assert.equal(urgent(waiting, 61000), false)
  assert.equal(urgent(waiting, 61001), true)
})

test('角色与台词按任务、工具和状态更新', () => {
  const [lead, worker] = studioSeats(0)
  assert.equal(identity(lead), '协调 Bot')
  assert.equal(identity({ ...worker, role: 'Agent' }), '终端')
  assert.deepEqual(
    ['独立只读代码评审：登录', 'test', '拍摄屋顶', '修复登录流程', 'Review', 'inspect'].map((title) =>
      identity({ ...worker, title })
    ),
    ['评审', '测试', '调研', '开发', '评审', '调研']
  )
  for (const title of ['只读盘点：核实屋顶构件', '独立只读代码评审：核实屋顶构件'])
    assert.equal(speech({ ...worker, title, action: 'thinking' }), '核实屋顶构件')
  assert.deepEqual(
    ['Read', 'Edit', 'Search', 'Bash'].map((tool) => speech({ ...worker, action: action(tool) })),
    ['翻看文件…', '改代码中…', '搜索代码中…', '跑命令中…']
  )
  assert.deepEqual(
    (['completed', 'failed', 'waiting', 'blocked'] as const).map((state) =>
      speech({ ...worker, state })
    ),
    ['搞定，歇会儿', '遇到报错！', '等你拍板！', '等你拍板！']
  )
})

test('办公室名牌保留身份、型号与完整英文动作', () => {
  const seats = studioSeats(0)
  assert.deepEqual(
    seats.slice(0, 6).map((s) => caption(s, false)),
    [
      { label: '协调 Bot', pill: 'waiting' },
      { label: '评审 · Opus 5.5', pill: 'reading' },
      { label: '开发 · Astra', pill: 'coding' },
      { label: '测试 · Neon', pill: 'running' },
      { label: '复审 · Carbon', pill: 'done' },
      { label: '开发 · Astra', pill: 'coding' }
    ]
  )
  assert.deepEqual(caption({ ...seats[1], action: 'searching' }, true), {
    label: '评审 Opus 5.5',
    pill: 'searching'
  })
})
