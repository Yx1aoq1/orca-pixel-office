import { assert, test } from 'orca/testing'
import { type Seat, type Studio } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { tracks } from '../pixel/scenery'
import { transitions } from '../panel/transitions'
import { departure } from '../pixel/beam'
import { deskCell, deskStride } from '../pixel/layout'
import { panelHarness } from './panel-harness'

const [, a, b, c, other] = studioSeats(1000000)
function snapshotOf(...seats: Seat[]): Studio {
  return { seats }
}

test('首次静置，离场锁定原位，入座与离场分别按时结束', () => {
  const m = transitions()
  m.project(snapshotOf(a, b), undefined, '', false, 0, 3, 164)
  assert.equal(m.effects.size, 0)
  const slot = m.slots.get(a.id)
  const next = m.project(snapshotOf(b, c), undefined, '', false, 100, 3, 164)
  assert.equal(next.current.members.length, 3)
  assert.deepEqual(m.slots.get(a.id), slot)
  assert.equal(m.slots.get(c.id)?.row, 1)
  assert.equal(m.effects.get(a.id)?.kind, 'depart')
  assert.equal(m.effects.get(c.id)?.kind, 'arrive')
  assert.equal(m.expired(799), false)
  assert.equal(m.expired(800), true)
  m.project(snapshotOf(b, c), undefined, '', false, 800, 3, 164)
  assert.equal(m.effects.has(c.id), false)
  const endTime = 100 + departure(100, 123, 164).duration
  assert.equal(m.expired(endTime - 1), false)
  assert.equal(m.expired(endTime), true)
  const end = m.project(snapshotOf(b, c), undefined, '', false, endTime, 3, 164)
  assert.equal(end.current.members.length, 2)
  assert.equal(m.effects.size, 0)
  assert.equal(m.slots.has(a.id), false)
})

test('最后一位离场播完才换房或收起，临时消失后恢复不重复占座', () => {
  for (const rest of [[], [other]]) {
    const m = transitions()
    m.project(snapshotOf(a, ...rest), a.project, '', false, 0, 3, 164)
    const endTime = 10 + departure(10, 82, 164).duration
    for (const t of [10, 400, endTime - 1]) {
      const frame = m.project(snapshotOf(...rest), a.project, '', false, t, 3, 164)
      assert.equal(frame.current.key, a.project)
      assert.equal(frame.current.members[0].id, a.id)
    }
    assert.equal(
      m.project(snapshotOf(...rest), a.project, '', false, endTime, 3, 164).current?.key,
      rest[0]?.project
    )
  }
  const m = transitions()
  m.project(snapshotOf(a), undefined, '', false, 0, 3, 164)
  m.project(snapshotOf(), undefined, '', false, 1, 3, 164)
  assert.equal(m.project(snapshotOf(a), undefined, '', false, 100, 3, 164).current.members.length, 1)
  assert.equal(m.effects.size, 0)
})

test('切站、搜索、隐藏恢复和数据降级不产生过渡', () => {
  const m = transitions()
  m.project(snapshotOf(a, other), a.project, '', false, 0, 3, 164)
  const switched = m.project(snapshotOf(a, other), other.project, '', false, 10, 3, 164)
  assert.equal(switched.current.key, other.project)
  assert.equal(m.effects.size, 0)
  const restored = m.project(snapshotOf(a, other), a.project, '', false, 20, 3, 164)
  assert.equal(restored.current.key, a.project)
  assert.equal(m.effects.size, 0)
  m.project(snapshotOf(a), undefined, '', false, 30, 3, 164)
  assert.equal(m.effects.size, 0)
  m.project(snapshotOf(a, b), undefined, '登录', false, 40, 3, 164)
  m.project(snapshotOf(a, b), undefined, '', false, 50, 3, 164)
  assert.equal(m.effects.size, 0)
  m.project(snapshotOf(a), undefined, '', false, 60, 3, 164)
  assert.equal(m.effects.size, 1)
  m.project(snapshotOf(b), undefined, '', true, 70, 3, 164)
  assert.equal(m.effects.size, 0)
  m.project(snapshotOf(c), undefined, '', false, 80, 3, 164)
  assert.equal(m.effects.size, 0)
  m.project({ ...snapshotOf(a), warning: 'Host' }, undefined, '', false, 90, 3, 164)
  m.project(snapshotOf(a, b), undefined, '', false, 100, 3, 164)
  assert.equal(m.effects.size, 0)
})

test('预览补全项目后触发入座，终端离开保存失败快照，状态变化不触发传送', () => {
  const m = transitions()
  const agent: Seat = { ...b, role: 'Agent', owner: undefined, state: 'failed' }
  m.project(snapshotOf(a), a.project, '', false, 0, 3, 164)
  m.project(snapshotOf(a, { ...b, project: undefined, path: undefined }), a.project, '', false, 5, 3, 164)
  m.project(snapshotOf(a, agent), a.project, '', false, 10, 3, 164)
  assert.equal(m.effects.get(agent.id)?.kind, 'arrive')
  m.project(snapshotOf({ ...a, action: 'running' }, agent), a.project, '', false, 710, 3, 164)
  assert.equal(m.effects.size, 0)
  const last = m.project(snapshotOf(a), a.project, '', false, 711, 3, 164)
  assert.equal(last.current.members.find((s) => s.id === agent.id)?.state, 'failed')
  assert.equal(m.effects.get(agent.id)?.kind, 'depart')
})

test('多排相同 Astra 离场锁槽，撤场后按 ID 保留原造型并收拢', () => {
  for (const count of [6, 7, 10, 11]) {
    for (const index of [1, 4]) {
      const seats: Seat[] = Array.from({ length: count }, (_, i) => ({
        ...b,
        id: 'w' + String(i).padStart(2, '0'),
        state: 'completed',
        finished: 1
      }))
      const m = transitions()
      const project = (members: Seat[], t: number) =>
        m.project(snapshotOf(...members), undefined, '', false, t, 3, 164)
      project(seats, 0)
      const original = new Map(m.slots)
      const faces = seats.map((s) => m.look(s.id))
      const target = seats[index]
      const survivors = seats.filter((s) => s !== target)
      const end = 10 + departure(10, 82, 164).duration
      for (let t = 10; t < end; t += 10) {
        const view = project(survivors, t)
        assert.equal(view.current.members.length, count)
        assert.equal(m.rowCount(), Math.ceil(count / 3))
        assert.equal(m.linked(target), false)
        if (t === 10) {
          const lines = tracks(
            164,
            seats.map((s) => {
              const p = m.slots.get(s.id)!
              return {
                x: deskCell(164, p.columns, p.column, false).x,
                y: p.row * deskStride + 39,
                linked: m.linked(s)
              }
            }),
            3
          )
          assert.equal(
            lines.some(([, , x, y]) => x === 82 && y === Math.floor(index / 3) * deskStride + 10),
            false
          )
        }
        assert.equal(m.effects.get(target.id)?.kind, 'depart')
        for (const s of seats) assert.deepEqual(m.slots.get(s.id), original.get(s.id))
        assert.equal(new Set([...m.slots.values()].map((p) => p.row + ':' + p.column)).size, count)
      }
      const endView = project(survivors, end)
      assert.equal(endView.current.members.length, count - 1)
      assert.equal(m.slots.has(target.id), false)
      assert.equal(m.rowCount(), Math.ceil((count - 1) / 3))
      for (const s of survivors) {
        assert.deepEqual(m.look(s.id), faces[seats.indexOf(s)])
        assert.equal(m.linked(s), true)
      }
      assert.equal(m.slots.get(survivors[index].id)?.column, index % 3)
    }
  }
})

test('同会话从 Host 终端补全派工身份时不触发离场或到达', () => {
  const m = transitions()
  const agent: Seat = { ...b, id: 'agent:session', role: 'Agent', sessionId: 'session' }
  m.project(snapshotOf(agent, a), undefined, '', false, 0, 3, 164)
  const view = m.project(snapshotOf({ ...b, sessionId: 'session' }, a), undefined, '', false, 10, 3, 164)
  assert.equal(m.effects.size, 0)
  assert.equal(view.current.members.length, 2)
  assert.equal(m.slots.has(agent.id), false)
})

test('多位成员先后撤场，先完成的空槽继续计入房高直到最后一车离开', () => {
  const m = transitions()
  const seats = Array.from({ length: 7 }, (_, i) => ({ ...b, id: String(i) }))
  const show = (rows: Seat[], t: number) => m.project(snapshotOf(...rows), undefined, '', false, t, 3, 164)
  show(seats, 0)
  show(seats.slice(0, 6), 10)
  const rest = seats.slice(0, 6).filter((s) => s.id !== '1')
  show(rest, 510)
  const frame = show(rest, 3000)
  assert.equal(frame.current.members.length, 6)
  assert.equal(m.rowCount(), 3)
  assert.equal(m.slots.get('2')?.column, 2)
  show(rest, 510 + departure(510, 82, 164).duration)
  assert.equal(m.rowCount(), 2)
  assert.equal(m.slots.size, 5)
})

test('Panel 忽略低版本迟到 refresh 响应，并继续接收较新刷新及推送', async () => {
  let pushStudio!: (s: Studio) => void
  let pendingRefresh!: (s: Studio) => void
  const working = [a, b, c].map((s): Seat => ({ ...s, state: 'working' }))
  let revision = 100
  const snapshot = (seats: Seat[], revision: number, departed: string[] = []): Studio => ({
    seats,
    revision,
    departed
  })
  const plugin = {
    on(name: string, fn: (s: Studio) => void) {
      assert.equal(name, 'studio')
      pushStudio = fn
    },
    request(name: string) {
      if (name === 'getState') return Promise.resolve(snapshot(working.slice(0, 2), revision))
      assert.equal(name, 'refresh')
      return new Promise<Studio>((resolve) => {
        pendingRefresh = resolve
      })
    }
  }
  const { ids, tags, scheduled, mount, cleanup } = panelHarness(plugin)
  const main = tags.get('main')!
  const count = ids.get('count')!
  const desks = () => main.querySelectorAll('.staff').map((el) => el.dataset.key).sort()
  try {
    await mount()
    assert.equal(count.textContent, '● 2')
    assert.equal(scheduled.size, 2)

    count.onclick!()
    pushStudio(snapshot(working, (revision = 105)))
    assert.equal(count.textContent, '● 3')
    assert.deepEqual(desks(), working.map((s) => s.id).sort())

    pendingRefresh(snapshot(working.slice(0, 1), 102, [b.id, c.id]))
    await Promise.resolve()
    assert.equal(count.textContent, '● 3')
    assert.deepEqual(desks(), working.map((s) => s.id).sort())
    assert.deepEqual(main.querySelectorAll('.depart'), [])

    count.onclick!()
    pendingRefresh(snapshot(working.slice(0, 1), 104, [b.id, c.id]))
    await Promise.resolve()
    assert.equal(count.textContent, '● 3')
    assert.deepEqual(desks(), working.map((s) => s.id).sort())
    assert.deepEqual(main.querySelectorAll('.depart'), [])

    count.onclick!()
    pendingRefresh(snapshot(working.slice(0, 2), ++revision))
    await Promise.resolve()
    assert.equal(count.textContent, '● 2')
    pushStudio(snapshot(working, revision + 1))
    assert.equal(count.textContent, '● 3')
    assert.deepEqual(desks(), working.map((s) => s.id).sort())
    assert.deepEqual(main.querySelectorAll('.depart'), [])
    assert.equal(scheduled.size, 2)
  } finally {
    cleanup()
  }
})
