import type { Sprite } from './characters'
import { bowls, loungeLeft, wallHeight } from './layout'
import { tint, type painter } from './painter'

type Brush = ReturnType<typeof painter>
export const themes = ['board', 'lab', 'atelier', 'blinds'] as const
export type Theme = (typeof themes)[number]
const palettes = {
  board: ['#353855', '#656383', '#8bbfff', '#715794'],
  lab: ['#222344', '#444174', '#5ce9f5', '#285282'],
  atelier: ['#51353b', '#895453', '#ffbd77', '#ad5f53'],
  blinds: ['#223d49', '#436372', '#73dfba', '#356975']
}
const night = '#11172c',
  light = '#fff0ce',
  yellow = '#ffc96c',
  pink = '#ff7c91',
  cyan = '#67dfef',
  green = '#73dc95'
const paper = [pink, yellow, '#74bfff', green]

// 排序后再解决冲突，活动顺序变化不会交换两个项目的房间。
export function assignThemes(names: string[]) {
  const result = new Map<string, Theme>()
  for (const name of [...new Set(names)].sort()) {
    let hash = 2
    for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
    const used = new Set(result.values())
    let i = hash % 4
    while (used.size < 4 && used.has(themes[i])) i = (i + 1) % 4
    result.set(name, themes[i])
  }
  return result
}
export function station(theme: Theme, needs: number) {
  return { accent: palettes[theme][2], alert: needs > 0 }
}
export function thumbnail({ box }: Brush, theme: Theme, t: number, sprites: Sprite[] = []) {
  const [wall, frame, accent] = palettes[theme]
  box(0, 0, 25, 20, night)
  box(0, 0, 25, 9, wall)
  if (theme === 'board' || theme === 'atelier') {
    box(3, 1, 19, 7, theme === 'board' ? '#afc5d8' : '#c08356')
    for (let i = 0; i < 4; i++)
      box(4 + i * 5, 2 + (theme === 'atelier' ? i % 3 : 0), 3, theme === 'board' ? 4 : 3, paper[i])
  } else if (theme === 'lab') {
    for (const x of [2, 13]) {
      box(x, 1, 10, 7, night)
      for (let i = 1; i < 9; i++) box(x + i, 3 + ((i + t + x) % 3), 1, 1, x === 2 ? accent : '#cc8dff')
    }
  } else {
    for (let y = 1; y < 8; y += 2) box(2, y, 15, 1, accent)
    box(19, 1, 4, 7, frame)
    box(20, 2, 2, 4, yellow)
  }
  for (let i = 0; i < 3; i++) {
    const x = 2 + i * 8
    const s = sprites[i]
    box(x, 14, 5, 3, '#4a5577')
    if (!s) continue
    const y = s.state === 'working' ? 9 + ((t + i) % 2) : 10
    box(x + 1, y, 3, 4, tint(s))
    box(x, y + 1, 5, 2, tint(s))
    box(x + 1, y + 1, 1, 1, '#13192f')
    box(x, 14, 4, 1, tint(s))
  }
}
function shrub({ box }: Brush, x: number, y: number) {
  box(x - 3, y - 6, 7, 6, '#b26a4d')
  box(x - 4, y - 6, 9, 2, '#f0ad71')
  box(x, y - 15, 1, 9, green)
  for (let i = 0; i < 4; i++) {
    const left = x + (i % 2 ? -5 : 1),
      top = y - 10 - i * 2
    box(left, top, 5, 3, i % 2 ? '#54af80' : '#42946d')
    box(left + 1, top - 1, 3, 1, green)
  }
}
export function workshop(a: Brush, w: number, theme: Theme, t: number) {
  const { box } = a
  const [wall, frame, accent] = palettes[theme]
  const mid = Math.floor(w / 2),
    left = mid - 32
  box(0, 0, w, wallHeight, wall)
  for (let i = 0; i < w; i += 13) box(i, 0, 1, 26, frame + '62')
  box(0, 24, w, 2, frame)
  box(0, 26, w, 2, night)
  function lamp(x: number) {
    box(x, 0, 1, 8, night)
    box(x - 3, 5, 7, 2, '#b97752')
    box(x - 5, 7, 11, 2, yellow)
    box(x - 2, 9, 5, 2, light)
    for (let n = 0; n < 6; n++) box(x - 5 - n, 11 + 2 * n, 11 + 2 * n, 2, '#ffcf7120')
  }
  function shelf(x: number) {
    box(x, 4, 21, 22, night)
    for (const y of [5, 15]) {
      for (let i = 0; i < 5; i++) {
        const height = 4 + ((i + y) % 4)
        box(x + 1 + i * 4, y + 8 - height, 3, height, paper[(i + y) % 4])
        box(x + 1 + i * 4, y + 9 - height, 3, 1, light)
      }
      box(x, y + 8, 21, 2, frame)
    }
  }
  if (theme === 'board' || theme === 'atelier') {
    const wood = theme === 'atelier'
    box(left - 1, 2, 66, 22, night)
    box(left, 3, 64, 20, wood ? '#aa714e' : '#bbcedd')
    if (wood) {
      for (let i = 0; i < 8; i++) {
        const x = left + 3 + i * 7,
          y = 6 + ((i * 7) % 10)
        box(x, y + 1, 6, 6, '#7d483a')
        box(x, y, 6, 6, paper[i % 4])
        box(x + 2, y - 1, 2, 2, '#c53d4a')
        box(x + 1, y + 3, 4, 1, '#52324466')
      }
      shrub(a, 15, 26)
      lamp(27)
      const x = w - 24
      box(x, 8, 19, 18, night)
      box(x + 1, 9, 17, 15, frame)
      box(x + 4, 10, 11, 13, night)
      box(x + 3, 12, 13, 9, night)
      box(x + 7, 14, 5, 5, yellow)
      box(x + 9, 16, 1, 1, night)
      box(x - 2, 24, 23, 2, '#e49567')
    } else {
      for (let i = 0; i < 4; i++) {
        const x = left + 2 + i * 16
        box(x, 5, 12, 2, '#506084')
        for (let j = 0; j < 1 + ((i + 1) % 3); j++) {
          box(x, 8 + j * 5, 12, 4, paper[i])
          box(x + 2, 9 + j * 5, 7 - j, 1, '#40466599')
        }
      }
      lamp(left - 9)
      shelf(w - 24)
      shrub(a, 13, 26)
    }
  } else if (theme === 'lab') {
    box(0, 1, w, 2, '#7759da')
    box(3, 1, mid - 6, 1, cyan)
    box(mid + 3, 1, mid - 6, 1, '#e9a0ff')
    for (const x of [mid - 37, mid + 1]) {
      box(x, 5, 36, 18, night)
      box(x + 1, 6, 34, 16, '#172643')
      const c = x < mid ? cyan : '#ce94ff'
      for (let j = 0; j < 3; j++) box(x + 3, 8 + j * 2, 5 + ((j + t) % 8), 1, c)
      for (let j = 0; j < 30; j++)
        box(x + 3 + j, 17 + Math.round(Math.sin((j + t) * 0.66) * (j % 4)), 1, 2, c)
      box(x + 16, 23, 4, 2, frame)
      box(x + 11, 25, 14, 1, accent)
    }
    for (const x of [4, w - 24]) {
      box(x, 17, 20, 9, frame)
      box(x, 17, 20, 2, '#929fc2')
      box(x + 8, 21, 4, 1, night)
    }
    box(7, 5, 13, 12, night)
    box(7, 5, 13, 4, '#828aa4')
    box(15, 6, 3, 1, green)
    box(10, 12, 6, 4, light)
    box(16, 13, 2, 2, light)
    box(12, 9, 1, 3, '#b87851')
    for (let i = 0; i < 3; i++) {
      box(w - 22 + i * 5, 8 + i, 4, 9 - i, night)
      box(w - 21 + i * 5, 11 + i, 2, 5 - i, paper[i])
    }
  } else {
    box(left - 1, 2, 66, 21, night)
    for (let i = 0; i < 6; i++) {
      box(left, 3 + i * 3, 64, 2, frame)
      box(left, 5 + i * 3, 64, 1, i % 2 ? accent : '#448e9d')
    }
    for (const x of [left + 7, mid, left + 56]) box(x, 3, 1, 19, '#182a3c')
    box(6, 4, 17, 19, light)
    box(7, 5, 15, 17, '#365789')
    box(11, 8, 6, 5, yellow)
    for (let i = 0; i < 15; i++) box(7 + i, 14 + Math.abs(7 - i), 1, 8 - Math.abs(7 - i), night)
    const x = w - 25
    for (const i of [0, 20]) box(x + i, 4, 2, 22, night)
    for (const y of [13, 23]) box(x, y, 22, 2, frame)
    box(x + 4, 8, 6, 5, light)
    box(x + 10, 9, 2, 3, light)
    box(x + 14, 6, 4, 7, '#de815a')
    box(x + 4, 17, 13, 6, '#7395aa')
    box(x + 8, 18, 5, 2, night)
  }
}

// 以墙下沿为零点，仅在行间和列间走线。三列多排时改走第一、二列间的空隙。
export function tracks(w: number, spots: { x: number; y: number; linked: boolean }[], columns?: number) {
  const mid = Math.floor(w / 2)
  const lines: number[][] = []
  const linked = spots.filter((s) => s.linked)
  const rows = [...new Set(linked.map((s) => s.y))]
  if (!rows.length) return lines
  const firstRow = spots.filter((s) => s.y === spots[0].y)
  const lane = (columns ?? firstRow.length) === 3 ? Math.floor(w / 3) : mid
  let last = 0
  let inlet = mid
  // 第一排可能全是独立终端，仍要在这一排之前让出正中工位。
  if (rows[0] !== spots[0].y && lane !== mid) {
    last = spots[0].y - 35
    lines.push([mid, 0, mid, last], [mid, last, lane, last])
    inlet = lane
  }
  for (const y of rows) {
    const xs = linked.filter((s) => s.y === y).map((s) => s.x)
    const bus = y - 35
    lines.push([inlet, last, inlet, xs.includes(inlet) ? y - 29 : bus])
    const outlet = y === rows.at(-1) ? inlet : lane
    const left = Math.min(inlet, outlet, ...xs)
    const right = Math.max(inlet, outlet, ...xs)
    if (left !== right) lines.push([left, bus, right, bus])
    for (const x of xs) if (x !== inlet) lines.push([x, bus, x, y - 29])
    last = bus
    inlet = outlet
  }
  return lines
}
export function lounge(a: Brush, w: number, y: number, theme: Theme, t: number, kibble = 1) {
  const { box } = a
  const x = loungeLeft(w)
  const [, frame, accent, fabric] = palettes[theme]
  box(x + 1, y + 16, 90, 17, frame)
  box(x + 3, y + 17, 86, 15, '#282d47')
  for (let i = 0; i < 14; i++) box(x + 6 + i * 6, y + 30, 3, 1, frame)
  box(x + 10, y + 4, 42, 17, night)
  box(x + 11, y + 3, 40, 17, fabric)
  for (const dx of [12, 32]) {
    box(x + dx, y + 4, 18, 9, frame)
    box(x + dx, y + 4, 18, 1, accent)
    box(x + dx, y + 14, 18, 4, fabric)
    box(x + dx, y + 14, 18, 1, accent)
  }
  for (const dx of [8, 49]) {
    box(x + dx, y + 11, 5, 9, fabric)
    box(x + dx, y + 11, 5, 1, accent)
    box(x + dx + 1, y + 20, 3, 2, night)
  }
  box(x + 17, y + 9, 8, 6, '#e59767')
  box(x + 18, y + 10, 6, 1, yellow)
  box(x + 32, y + 24, 29, 2, '#a26950')
  box(x + 31, y + 21, 31, 3, '#df9868')
  for (const dx of [34, 57]) box(x + dx, y + 26, 2, 3, night)
  box(x + 42, y + 17, 5, 4, light)
  box(x + 47, y + 18, 2, 2, light)
  box(x + 43, y + 17, 3, 1, '#754636')
  for (let i = 0; i < 4; i++)
    box(x + 44 + Math.round(Math.sin(i + t * 0.6)), y + 15 - i, 1, 1, '#ced8ee')
  shrub(a, x + 82, y + 18)
  box(x + 65, y + 24, 16, 4, fabric)

  const { mat, water, food } = bowls(w, y)
  box(mat.x, mat.y, 21, 5, '#151a2b')
  box(mat.x + 1, mat.y + 1, 19, 3, '#39435c')
  box(water.x - 3, water.y + 1, 7, 4, '#6796c2')
  box(water.x - 4, water.y, 9, 2, '#acdafa')
  box(water.x - 3, water.y, 7, 1, '#5cbef1')
  box(water.x - 2 + Math.floor(t / 5) % 3, water.y, 2, 1, '#e1faff')
  box(food.x - 3, food.y + 1, 7, 4, '#c85560')
  box(food.x - 4, food.y, 9, 2, '#ff9089')
  box(food.x - 3, food.y, 7, 1, '#934c38')
  if (kibble > 0.3) box(food.x - 3, food.y - 1, 7, 2, '#c87b47')
  if (kibble > 0.65) box(food.x - 2, food.y - 2, 5, 2, '#e5a35f')
  box(food.x - 1, food.y - Math.round(kibble * 2), 2, 1, '#ffd681')
}
