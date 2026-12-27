import { assert, test } from 'orca/testing'
import type { Seat } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { badge, nameplate, refreshDelay } from '../panel/presentation'
import { Sessions, merge, seated, retained, type Space } from '../worker/roster'

test('完工与失败到期离座，等待和阻塞持续占座', () => {
  const now = 1e9
  for (const status of ['completed', 'failed'] as const) {
    assert.equal(retained(status, now - 899999, 15, now), true)
    assert.equal(retained(status, now - 900000, 15, now), false)
    assert.equal(retained(status, now, 0, now), false)
  }
  for (const status of ['working', 'blocked', 'waiting'] as const)
    assert.equal(retained(status, 0, 0, now), true)
})

test('同名分支按路径关联，不把结构化句柄作为 Host 终端 ID', () => {
  const s = { ...studioSeats(0)[1], path: '/one', terminalId: 'structworker_x' }
  const w: Space = {
    id: 'host',
    name: 'project',
    branch: 'main',
    path: '/one',
    agents: [
      {
        terminalId: null,
        agent: 'claude',
        task: { title: s.title },
        title: null,
        state: 'waiting',
        stateStartedAt: 1
      }
    ]
  }
  const [seat, ...others] = merge([s], [{ ...w, id: 'other', path: '/two', agents: [] }, w], true)
  assert.equal(seat.workspaceId, 'host')
  assert.equal(seat.state, 'waiting')
  assert.equal(seat.terminalId, undefined)
  assert.equal(others.length, 0)
  assert.equal(merge([], [w], false).length, 0)
})

test('闲置 Bot 常驻且过期终端不入座，空房间降频，保留可选闲置视图', () => {
  const now = 2000000
  const bot: Seat = { ...studioSeats(now)[0], state: 'idle', needs: [] }
  const space: Space = {
    name: 'project',
    path: '/project',
    branch: 'main',
    id: 'W',
    agents: [
      { state: 'done', title: null, agent: 'codex', terminalId: 'T', stateStartedAt: now - 900000 }
    ]
  }
  const rows = merge([bot], [space], true)
  assert.deepEqual(seated(rows, 15, false, now), [bot])
  assert.equal(refreshDelay([]), 4000)
  assert.deepEqual(
    seated(rows, 15, true, now).map((s) => s.state),
    ['idle', 'idle']
  )
  space.agents[0].stateStartedAt++
  const recent = merge([bot], [space], true)
  assert.deepEqual(
    seated(recent, 15, false, now).map((s) => s.state),
    ['idle', 'completed']
  )
  assert.deepEqual(seated(recent, 0, false, now), [bot])
  for (const state of ['working', 'blocked', 'waiting'] as const) {
    space.agents[0].state = state
    const active = seated(merge([bot], [space], true), 0)
    assert.equal(active.length, 2)
    assert.equal(refreshDelay(active), 2500)
  }
})

test('协调者可因自身活动、待拍板或在座派工单独入座', () => {
  const [lead, worker] = studioSeats(0)
  const idle: Seat = { ...lead, state: 'idle', needs: [] }
  const space: Space = {
    id: 'b',
    name: idle.name,
    path: '/home/.orca/bots/b',
    branch: null,
    agents: [{ state: 'waiting', title: null, agent: 'codex', terminalId: 'T', stateStartedAt: 1 }]
  }
  assert.deepEqual(
    seated(merge([idle], [space], false), 15).map((s) => s.state),
    ['waiting']
  )
  assert.equal(seated([{ ...idle, needs: ['确认'] }], 15).length, 1)
  assert.equal(seated([idle, worker], 15).length, 2)
  assert.equal(seated([idle, { ...worker, state: 'failed', finished: 1 }], 15, false, 1000000).length, 1)
})

test('同名 main 派工按工作区显示完整项目名，目录名与项目名可不同', () => {
  const [, a, , , b] = studioSeats(0)
  const spaces: Space[] = [
    {
      id: 'one',
      name: 'main',
      project: 'lantern-lab',
      branch: 'main',
      path: '/work/checkout',
      agents: []
    },
    {
      id: 'two',
      name: 'main',
      project: null,
      branch: 'main',
      path: '/work/orbit-notes/',
      agents: []
    }
  ]
  const workers = merge(
    [
      { ...a, project: undefined, path: spaces[0].path },
      { ...b, project: undefined, path: spaces[1].path }
    ],
    spaces.reverse(),
    true
  )
  assert.deepEqual(workers.map(nameplate), [
    { project: 'lantern-lab', branch: '⎇ main' },
    { project: 'orbit-notes', branch: '⎇ main' }
  ])
  assert.deepEqual(
    workers.map((s) => s.path),
    ['/work/checkout', '/work/orbit-notes/']
  )
  assert.deepEqual([a, b].map(nameplate), workers.map(nameplate))
})

test('普通终端使用项目名和实际分支，Agy 与精确型号分别显示', () => {
  const [agent] = merge(
    [],
    [
      {
        id: 'w',
        name: 'worktree',
        path: '/repo/opal-checkout',
        branch: 'feat/paper-comet',
        project: 'opal-sundial',
        agents: [
          { state: 'working', agent: 'antigravity', stateStartedAt: 1, title: null, terminalId: 'term' }
        ]
      }
    ],
    true
  )
  assert.deepEqual(nameplate(agent), { project: 'opal-sundial', branch: '⎇ feat/paper-comet' })
  assert.equal(badge(agent), 'Agy')
  assert.deepEqual(studioSeats(0).slice(1, 6).map(badge), ['Opus 5.5', 'Astra', 'Neon', 'Carbon', 'Astra'])
})

test('无效历史会话不占座，停用工作区需终端和实时状态双重佐证', () => {
  const w: Space = {
    id: 'old',
    name: 'main',
    branch: 'main',
    path: '/opal-riddle',
    agents: [
      { state: 'working', stateStartedAt: 1, terminalId: null, title: null, agent: 'antigravity' }
    ]
  }
  for (const status of [
    { state: 'inactive', terminalCount: 1 },
    { state: 'working', terminalCount: 0 }
  ]) {
    w.status = status
    w.agents[0].terminalId = null
    assert.equal(merge([], [w], true).length, 0)
    w.agents[0].terminalId = 'T'
    assert.equal(merge([], [w], true).length, 0)
    assert.equal(merge([], [w], true, new Set(['T'])).length, 1)
  }
  w.status = undefined
  w.agents[0].terminalId = null
  assert.equal(merge([], [w], true).length, 0)
  w.status = { state: 'working', terminalCount: 1 }
  assert.equal(merge([], [w], true).length, 1)
})

test('派工完工后丢失标题仍识别 Host 会话，真实 PTY 独立入座', () => {
  const s = { ...studioSeats(0)[2], started: 100, path: '/code' }
  const sessions = new Sessions()
  const w: Space = {
    id: 'w',
    path: '/code',
    name: 'main',
    branch: 'main',
    agents: [
      {
        sessionId: 'saved',
        terminalId: null,
        title: null,
        task: { title: s.title },
        state: 'working',
        agent: 'codex',
        stateStartedAt: 101
      }
    ]
  }
  merge([s], [w], true, new Set(), sessions)
  assert.equal(sessions.has(s.id, 'saved'), true)
  const done: Seat = { ...s, state: 'completed', finished: 1000 }
  sessions.prune([done])
  w.agents = [
    {
      sessionId: 'saved',
      terminalId: null,
      title: 'main',
      state: 'done',
      agent: 'codex',
      stateStartedAt: 8000
    }
  ]
  w.agents.push({ ...w.agents[0], terminalId: 'real', sessionId: 'other', task: { title: s.title } })
  const rows = merge([done], [w], true, new Set(), sessions)
  assert.deepEqual(
    rows.map((r) => r.id),
    [s.id, 'agent:real']
  )
  w.agents[0].stateStartedAt = 130000
  assert.equal(merge([done], [w], true, new Set(), sessions).length, 2)
  sessions.prune([])
  assert.equal(sessions.has(s.id, 'saved'), false)
})

test('结构化回声限同工作区、同家族、存活期间至完工后 120 秒', () => {
  for (const [model, agent] of [
    ['gpt-6.3-astra', 'codex'],
    ['gemini-4-neon', 'antigravity'],
    ['claude-opus-5-5', 'claude']
  ]) {
    const s: Seat = {
      ...studioSeats(0)[2],
      path: '/code/',
      started: 500,
      finished: 1000,
      state: 'completed',
      model
    }
    const w: Space = {
      id: 'w',
      path: '/code',
      name: 'main',
      branch: 'main',
      agents: [{ terminalId: null, title: 'main', state: 'done', agent, stateStartedAt: 8000 }]
    }
    for (const at of [499, 500, 8000, 121000, 121001]) {
      w.agents[0].stateStartedAt = at
      assert.equal(merge([s], [w], true).length, at < 500 || at > 121000 ? 2 : 1)
    }
    w.agents[0].stateStartedAt = 8000
    assert.equal(merge([s], [{ ...w, path: '/else' }], true).length, 2)
    assert.equal(merge([s], [{ ...w, agents: [{ ...w.agents[0], agent: 'other' }] }], true).length, 2)
  }
})

test('留座结束后同会话的晚到 done 不得在项目里变成独立终端', () => {
  const sessions = new Sessions()
  sessions.remember('gone', 'session')
  const w: Space = {
    id: 'host',
    name: 'p',
    path: '/p',
    branch: 'main',
    agents: [
      {
        terminalId: null,
        agent: 'codex',
        state: 'done',
        stateStartedAt: Date.now(),
        title: 'main',
        sessionId: 'session'
      }
    ]
  }
  sessions.prune([], [w])
  assert.equal(merge([], [w], true, new Set(), sessions).length, 0)
  w.agents[0].terminalId = 'real'
  sessions.prune([], [w])
  assert.equal(merge([], [w], true, new Set(), sessions).length, 1)
  assert.equal(sessions.has('gone', 'session'), false)
})
