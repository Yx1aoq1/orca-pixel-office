import { active, type Seat } from '../shared/protocol'

// 使用固定的字典序，避免接口返回顺序、状态和时间戳参与工位分配。
function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

function byName(a: string, b: string) {
  return compare(a.toLowerCase(), b.toLowerCase())
}

export function studioRooms(seats: Seat[], selected?: string, query = '') {
  const q = query.trim().toLowerCase()
  const matches = (s: Seat) =>
    [s.name, s.project, s.title, s.branch, s.model, s.path, s.source, ...(s.needs || [])]
      .join(' ')
      .toLowerCase()
      .includes(q)
  const bots = seats
    .filter((s) => s.role === 'Bot')
    .sort((a, b) => byName(a.name, b.name) || compare(a.id, b.id))
  const groups = new Map<string, Seat[]>()
  for (const s of seats) {
    if (s.role === 'Bot' || !matches(s)) continue
    const key = s.projectId || s.project || s.path || s.workspaceId || s.id
    const rows = groups.get(key) ?? []
    rows.push(s)
    groups.set(key, rows)
  }
  const rooms = [...groups].flatMap(([key, rows]) => {
    if (!rows.some((s) => active(s) || s.state === 'completed' || s.state === 'failed')) return []
    rows.sort((a, b) => compare(a.id, b.id))
    const members = rows.filter((s) => s.state !== 'idle')
    const branch =
      members.find((s) => s.branch === 'main' || s.branch === 'master')?.branch || members[0].branch
    const owners = bots.filter((b) => members.some((s) => s.owner === b.id))
    const counts = { blocked: 0, waiting: 0, failed: 0, working: 0, completed: 0 }
    for (const { state } of members) {
      if (state !== 'idle' && state !== 'paused') counts[state]++
    }
    return [
      {
        key,
        name: members[0].project || members[0].branch || '',
        branch,
        owners,
        needs: counts.blocked + counts.waiting + counts.failed,
        blocked: counts.blocked,
        waiting: counts.waiting,
        failed: counts.failed,
        working: counts.working,
        done: counts.completed,
        members: rows
      }
    ]
  })
  rooms.sort((a, b) => byName(a.name, b.name) || compare(a.key, b.key))
  return {
    bots,
    highlighted: new Set(
      bots.filter((b) => q && (matches(b) || rooms.some((r) => r.owners.includes(b)))).map((b) => b.id)
    ),
    rooms,
    current: rooms.find((r) => r.key === selected) ?? rooms.find((r) => r.working || r.needs) ?? rooms[0]
  }
}

export type Room = ReturnType<typeof studioRooms>['rooms'][number]
