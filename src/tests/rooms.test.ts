import { assert, test } from 'orca/testing'
import type { Seat } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { studioRooms } from '../panel/rooms'

test('状态、动作、时间和输入顺序变化时项目、Bot、成员顺序不变', () => {
  const [bot, worker] = studioSeats(1000000)
  const seats: Seat[] = [
    { ...bot, id: 'b2', name: 'Beta' },
    { ...bot, id: 'b1', name: 'alpha', state: 'idle', needs: [] },
    { ...worker, id: 'w3', project: 'Zeta', projectId: 'p1', owner: 'b2' },
    { ...worker, id: 'w2', project: 'alpha', projectId: 'p2', owner: 'b1' },
    { ...worker, id: 'w1', project: 'alpha', projectId: 'p2', owner: 'b2' }
  ]
  const snapshot = (rows: Seat[]) => {
    const { bots, rooms } = studioRooms(rows)
    return {
      bots: bots.map((b) => b.id),
      projects: rooms.map((r) => r.key),
      owners: rooms[0].owners.map((b) => b.id),
      workers: rooms[0].members.map((m) => m.id)
    }
  }
  const expected = {
    bots: ['b1', 'b2'],
    projects: ['p2', 'p1'],
    owners: ['b1', 'b2'],
    workers: ['w1', 'w2']
  }
  assert.deepEqual(snapshot(seats), expected)
  const changed = seats
    .map(
      (s, i): Seat => ({
        ...s,
        state: (['idle', 'working', 'completed', 'waiting', 'failed'] as const)[i],
        action: 'coding',
        started: 90000 - i,
        stateSince: 80000 + i,
        needs: []
      })
    )
    .reverse()
  assert.deepEqual(snapshot(changed), expected)
  assert.equal(studioRooms(changed).rooms[0].needs, 2)
})

test('同名项目和 Bot 以唯一键兜底，默认选站不改变排序，手动选择优先', () => {
  const [bot, worker] = studioSeats(1000000)
  const rows: Seat[] = [
    { ...bot, name: 'team', id: 'b' },
    { ...bot, name: 'Team', id: 'a' },
    { ...worker, project: 'alpha', projectId: 'z', id: 'first' },
    { ...worker, project: 'ALPHA', projectId: 'a', id: 'second', state: 'completed' }
  ]
  for (const state of ['working', 'waiting', 'failed', 'completed'] as const) {
    rows[2].state = state
    const view = studioRooms(rows)
    assert.deepEqual(
      view.bots.map((b) => b.id),
      ['a', 'b']
    )
    assert.deepEqual(
      view.rooms.map((r) => r.key),
      ['a', 'z']
    )
    assert.equal(view.current.key, state === 'completed' ? 'a' : 'z')
    assert.equal(studioRooms(rows, 'a').current.key, 'a')
    assert.equal(studioRooms(rows, 'expired').current.key, view.current.key)
  }
})

test('两项目交替开工与完工时只改变默认选站', () => {
  const worker = studioSeats(1000000)[1]
  const names = ['lantern-lab', 'orbit-notes']
  for (const active of [0, 1, 0]) {
    const workers = names.map((project, index): Seat => ({
      ...worker,
      project,
      id: project,
      state: index === active ? 'working' : 'completed',
      started: index === active ? 200 : 100
    }))
    const { rooms, current } = studioRooms(workers.reverse())
    assert.deepEqual(rooms.map((room) => room.name), names)
    assert.equal(current.name, names[active])
  }
})

test('三段布局常驻四位 Bot，站台只按项目收纳成员并自动切换', () => {
  const seats = studioSeats(0)
  const { bots, rooms, current } = studioRooms(seats)
  assert.equal(bots.length, 4)
  assert.equal(studioRooms(seats, undefined, 'Astra').bots.length, 4)
  assert.deepEqual(
    rooms.map((r) => [r.name, r.working, r.done]),
    [
      ['lantern-lab', 3, 0],
      ['orbit-notes', 1, 1]
    ]
  )
  assert.equal(current.name, 'lantern-lab')
  assert.equal(
    rooms.some((r) => r.members.some((s) => s.role === 'Bot')),
    false
  )
  assert.equal(studioRooms(seats, rooms[1].key).current.name, 'orbit-notes')
  assert.equal(
    studioRooms([...bots, ...rooms[1].members], current.key).current.name,
    'orbit-notes'
  )
  assert.equal(studioRooms([...bots, { ...seats[1], role: 'Agent', state: 'idle' }]).rooms.length, 0)
  assert.equal(studioRooms(bots).current, undefined)
})
