import type { Seat, Studio } from '../shared/protocol'
import { assign, type Look } from '../pixel/characters'
import { departure, finished, type Beam } from '../pixel/beam'
import { deskCell } from '../pixel/layout'
import { studioRooms, type Room } from './rooms'
import { toSprite } from './presentation'

// 保留原行列，离场时不让相邻工位提前挪到空位。新成员同时出现时另起一行。
export function transitions() {
  let previous: Room | undefined
  let previousQuery = ''
  let ids = new Set<string>()
  const slots = new Map<string, { row: number; column: number; columns: number }>()
  let columns = 0
  let looks = new Map<string, Look>()
  function isLeaving(id: string) {
    return effects.get(id)?.kind === 'depart'
  }
  function linked(s: Seat) {
    return !!s.owner && !isLeaving(s.id)
  }
  const effects = new Map<string, Beam>()
  function reset() {
    previous = undefined
    ids.clear()
    slots.clear()
    effects.clear()
    looks.clear()
  }
  function expired(now: number) {
    for (const fx of effects.values()) if (finished(fx, now)) return true
    return false
  }
  function project(
    state: Studio,
    selected: string | undefined,
    query: string,
    hidden: boolean,
    now: number,
    cols: number,
    width: number
  ) {
    let view = studioRooms(state.seats, selected, query)
    if (hidden || query !== previousQuery || cols !== columns) reset()
    previousQuery = query
    columns = cols
    if (hidden) return view
    for (const [id, fx] of effects) if (finished(fx, now)) effects.delete(id)
    const present = new Set(state.seats.map((s) => s.id))
    const current = view.current
    const old = previous
    // Host 终端补全派工身份时，旧 ID 和新 ID 是同一会话，不能同时播出入场。
    const changedIdentity = (s: Seat, others: Seat[]) =>
      !!s.sessionId &&
      others.some(
        (other) => other.sessionId === s.sessionId && (s.role === 'Agent' || other.role === 'Agent')
      )
    if (old)
      for (const s of old.members) {
        if (isLeaving(s.id) && changedIdentity(s, state.seats)) effects.delete(s.id)
      }
    // 旧快照没有离座字段，仍按名单差集推断。空数组表示本帧无人离座。
    const departed = state.departed && new Set(state.departed)
    const gone = state.warning
      ? []
      : (old?.members.filter(
          (s) =>
            ids.has(s.id) &&
            !present.has(s.id) &&
            (!departed || departed.has(s.id)) &&
            !changedIdentity(s, state.seats)
        ) ?? [])
    const last =
      old && !view.rooms.some((r) => r.key === old.key) && old.members.every((s) => !present.has(s.id))
    // 留住最后一桌，直到最后一个离场帧。
    const holding = last && (gone.length > 0 || [...effects.values()].some((f) => f.kind === 'depart'))
    if (old && old.key !== current?.key && (!holding || (selected && selected !== old.key))) reset()
    if (previous) {
      function route(id: string, start: number) {
        const slot = slots.get(id)!
        const x = deskCell(width, slot.columns, slot.column, false).x
        return departure(start, x, width)
      }
      for (const s of gone) effects.set(s.id, route(s.id, now))
      // 同列数下拖动侧栏时沿用起点时间，更新停靠点和画布出口。
      for (const [id, fx] of effects)
        if (fx.kind === 'depart' && fx.width !== width) {
          effects.set(id, route(id, fx.start))
        }
      const room = holding ? previous : current
      const members = holding ? [] : room.members
      // 新派工预览可能已带 ID，待 worker-show 补全项目时才真正进入当前房间。
      const visibleIds = new Set(previous.members.map((s) => s.id))
      for (const s of members) {
        if (effects.get(s.id)?.kind === 'depart') effects.delete(s.id)
        else if (!state.warning && !visibleIds.has(s.id) && !changedIdentity(s, previous.members))
          effects.set(s.id, { kind: 'arrive', start: now })
      }
      const shadows = previous.members.filter(
        (s) => effects.get(s.id)?.kind === 'depart' && !present.has(s.id)
      )
      if (shadows.length) {
        const combined = [...members, ...shadows]
        const order = new Map(previous.members.map((s, i) => [s.id, i]))
        combined.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
        if (holding) view = studioRooms([...state.seats, ...shadows], room.key, query)
        view.current = { ...room, members: combined }
      }
    }
    const rows = view.current?.members ?? []
    const locked = rows.some((s) => isLeaving(s.id))
    // 全部离场影子出屏前，保留整份槽位表（包括先结束的空槽）。
    const variants = assign(rows.map((s) => toSprite(s)), looks)
    looks = new Map(rows.map((s, i) => [s.id, variants[i]]))
    if (!locked) slots.clear()
    const nextRow = locked ? Math.max(-1, ...Array.from(slots.values(), (p) => p.row)) + 1 : 0
    const additions = rows.filter((s) => !slots.has(s.id))
    additions.forEach((s, i) =>
      slots.set(s.id, {
        row: nextRow + Math.floor(i / cols),
        column: i % cols,
        columns: Math.min(cols, additions.length - Math.floor(i / cols) * cols)
      })
    )
    ids = present
    previous = view.current
    if (state.warning && !locked) previous = undefined
    return view
  }
  return {
    project,
    reset,
    expired,
    effects,
    slots,
    linked,
    look: (id: string) => looks.get(id)!,
    rowCount: () => Math.max(-1, ...Array.from(slots.values(), (s) => s.row)) + 1
  }
}
