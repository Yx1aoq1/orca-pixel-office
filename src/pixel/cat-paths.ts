import { bowls, deskHalf, keyboard, loungeHeight, loungeLeft, minLoungeWidth } from './layout'
import type { DeskSpot } from './scene'

const deskSide = { x: deskHalf + 5, y: 12 }
export type Point = { x: number; y: number }
export type CatRoom = { width: number; height: number; loungeY?: number; spots: DeskSpot[] }

export function keys({ x, y }: Point): Point {
  return { x: x + keyboard.left + Math.floor(keyboard.width / 2), y: y + keyboard.top + 1 }
}

export function catPaths({ width, height, loungeY: y, spots }: CatRoom) {
  const x = loungeLeft(width)
  if (y === undefined || y + loungeHeight > height || width < minLoungeWidth) return
  const front = y + 33
  const aisle = y - 2
  const dishes = bowls(width, y)
  // 两爪停在碗沿后方一格，低头时口鼻向左探六格，喝水时沿碗后的小径平移。
  const eat = { x: dishes.food.x + 6, y: dishes.food.y - 1 }
  const drink = { x: dishes.water.x + 6, y: dishes.water.y - 1 }
  const lanes = new Set([front, aisle, eat.y])
  const dust = { x: x + 38, y: aisle }
  const gaps = new Set([x + 95, x - 2])
  // 只对地面爪印做碰撞检测。将障碍两侧拓宽到能容纳收尾直行的十格宽小猫。
  const blocks = [
    { left: x + 8, right: x + 87, top: y + 1, bottom: y + 21 }, // 沙发至盆栽
    { left: x + 31, right: x + 61, top: y + 17, bottom: y + 28 }, // 茶几
    { left: dishes.mat.x, right: dishes.mat.x + 20, top: dishes.food.y, bottom: dishes.mat.y + 4 }
  ]
  for (const desk of spots) {
    for (const sign of [-1, 1]) {
      const column = desk.x + sign * deskSide.x
      if (column >= 10 && column < width - 10) gaps.add(column)
    }
    if (desk.y + 39 < aisle) lanes.add(desk.y + 39)
    blocks.push({
      left: desk.x - deskHalf,
      right: desk.x + deskHalf - 1,
      top: desk.y - 23,
      bottom: desk.y + 15
    })
  }
  function clear(a: Point, b = a) {
    const left = Math.min(a.x, b.x) - 5
    const right = Math.max(a.x, b.x) + 4
    const top = Math.min(a.y, b.y) - 2
    const bottom = Math.max(a.y, b.y)
    return left >= 0 && right < width && top >= 0 && bottom < height &&
      !blocks.some(r => left <= r.right && right >= r.left && top <= r.bottom && bottom >= r.top)
  }

  // 过道交点按实际工位布局生成。横移只走主过道、排间或地毯前缘，纵移须整段无障碍。
  function route(from: Point, to: Point) {
    if (!clear(from) || !clear(to)) return
    const columns = new Set([from.x, to.x, ...gaps])
    const rows = new Set([to.y, ...lanes])
    const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
    const key = (p: Point) => p.x + ',' + p.y
    const queue = [{ point: from, path: [] as Point[], length: 0, cost: 0 }]
    const best = new Map([[key(from), 0]])
    while (queue.length) {
      queue.sort((a, b) => b.cost - a.cost)
      const { point, path, length } = queue.pop()!
      if (length > best.get(key(point))!) continue
      if (!distance(point, to)) return path
      function add(next: Point) {
        const total = length + distance(point, next)
        if (total >= (best.get(key(next)) ?? Infinity) || !clear(point, next)) return
        best.set(key(next), total)
        queue.push({ point: next, path: [...path, next], length: total, cost: total + distance(next, to) })
      }
      for (const row of rows) add({ x: point.x, y: row })
      if (lanes.has(point.y)) {
        for (const column of columns) add({ x: column, y: point.y })
      }
    }
  }

  function approach(desk: Point, sign: number) {
    return { x: desk.x + sign * deskSide.x, y: desk.y + deskSide.y }
  }
  function beside(desk: Point) {
    const sides = desk.x < width / 2 ? [1, -1] : [-1, 1]
    return sides.map(sign => approach(desk, sign)).find(p => gaps.has(p.x) && clear(p))
  }

  // 只在选定逗猫动作时测量同行桌沿。外列向内，内列优先选择余量更大的一侧。
  function tease(desk: Point) {
    // 桌板覆盖 [x - 20, x + 20)，按左右各自最后一格可用像素计距。
    let left = desk.x, right = width - 1 - desk.x
    for (const other of spots) {
      if (other.y !== desk.y) continue
      if (other.x < desk.x) left = Math.min(left, desk.x - other.x - deskHalf)
      if (other.x > desk.x) right = Math.min(right, other.x - desk.x - deskHalf - 1)
    }
    const atLeft = left === desk.x
    const atRight = right === width - 1 - desk.x
    const first = left > right ? -1 : 1
    const sides = atLeft === atRight ? [first, -first] : [atLeft ? 1 : -1]
    for (const sign of sides) {
      const side = approach(desk, sign)
      if (!gaps.has(side.x) || !clear(side)) continue
      // 站立、阴影和爱心离脚心最远 4 格，再留 5 格空隙。窄缝改在桌前角收爪。
      const space = sign < 0 ? left : right
      return { side, compact: space < deskSide.x + 4 + 5 }
    }
  }
  return {
    bowls: dishes, eat, drink,
    bed: { x: x + 73, y: y + 26 },
    groom: { x: x + 68, y: front },
    stretch: { x: x + 87, y: front },
    plant: { x: x + 95, y: y + 16 },
    launch: { x: x + 22, y: y + 26 },
    cushion: { x: x + 39, y: y + 16 },
    stalk: { x: dust.x + 27, y: dust.y },
    dust, aisle, route, beside, tease, clear,
    // 仅在重排后旧落点被新家具占用时，选取同一高度最近的空隙。
    reflow(p: Point) {
      if (clear(p)) return p
      return Array.from(gaps, x => ({ x, y: p.y }))
        .filter(point => clear(point))
        .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0]
    }
  }
}
