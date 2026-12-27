import { shine, type Motion } from './beam'
import { createCat, type CatFrame } from './cat'
import { drawCat } from './cat-art'
import type { Look, Sprite } from './characters'
import type { painter } from './painter'
import { lounge, station, thumbnail, tracks, workshop, type Theme } from './scenery'
import { createWorkerAnimations } from './worker-anim'

type Brush = ReturnType<typeof painter>

export type DeskSpot = {
  id: string
  x: number
  y: number
  row: number
  column: number
  linked: boolean
  sprite: Sprite
  look: Look
  motion?: Motion
}

type Grid = {
  art: Brush
  front?: Brush
  acquireFront?: () => Brush
  height: number
  columns: number
  spots: DeskSpot[]
  loungeY?: number
}

export type SceneLayout = {
  width: number
  wall: Brush
  lobby?: Grid
  thumbnails: { art: Brush; theme: Theme; sprites: Sprite[] }[]
  project?: { backdrop: Brush; theme: Theme; grid: Grid }
}

// 布局变化时重算走线。每帧只读取工位的最新提醒和动作，底图与前景共用一份动作帧。
function gridLayer(grid: Grid, width: number, workers: ReturnType<typeof createWorkerAnimations>, theme?: Theme) {
  const { art, height, columns, spots, loungeY } = grid
  const lines = tracks(width, spots, columns)
  let clearFront = !!grid.front
  const roomColor = station(theme ?? 'board', 0).accent
  return (t: number, cat?: CatFrame) => {
    art.box(0, 0, width, height, !theme ? '#20253b' : '#22283e')
    for (let x = 0; x < width; x += 14) art.box(x, 0, 1, height, '#191e30')
    for (let y = 0; y < height; y += 14) art.box(0, y, width, 1, '#191e30')
    if (theme && loungeY !== undefined && cat) lounge(art, width, loungeY, theme, t, cat.kibble)
    if (lines.length) {
      const mid = Math.floor(width / 2)
      art.box(mid - 5, 0, 11, 4, '#10172b')
      art.box(mid - 3, 0, 7, 2, roomColor)
      for (const [x, y, a, b] of lines) {
        const n = Math.abs(a - x) + Math.abs(b - y)
        for (let k = t % 4; k <= n; k += 4)
          art.box(x + k * Math.sign(a - x) - 1, y + k * Math.sign(b - y), 2, 2, roomColor)
      }
    }
    spots.forEach(({ id, sprite, x, y, look, motion }, i) => {
      const playing = cat?.pose === 'tease' && cat.targetId === id
      if (!motion?.carrying)
        art.desk(x, y, sprite, t + 3 * i, look, motion, playing ? -cat.direction : 0, workers.frame(id))
      if (motion) shine(art, x, y, motion)
    })
    if (cat?.front) grid.front ??= grid.acquireFront?.()
    const front = grid.front
    if (clearFront) front?.clear()
    clearFront = !!cat?.front
    const bounds = cat && drawCat(cat.front && front ? front.box : art.box, cat)
    if (!front) return bounds
    for (const { sprite, y, look, motion } of spots) {
      if (!motion?.crew) continue
      clearFront = true
      if (motion.carrying) front.desk(motion.cartX, y, sprite, t, look, motion)
      front.cart(motion, y, t)
    }
    return bounds
  }
}

export function createScene(rng = Math.random) {
  function actors() {
    // 共用首个随机数作为房间种子，增删工位不会改变黑猫下一次拜访的目标。
    const seed = rng()
    let first: number | undefined = seed
    const cat = createCat(() => {
      const roll = first ?? rng()
      first = undefined
      return roll
    })
    return { cat, workers: createWorkerAnimations(seed) }
  }
  let { cat, workers } = actors()
  let projectLayer: ReturnType<typeof gridLayer> | undefined
  let bounds: ReturnType<typeof drawCat> | undefined
  let frame: CatFrame | undefined
  let tick = 0
  let layers: ((t: number) => void)[] = []
  return {
    layout({ width, wall, lobby, thumbnails, project }: SceneLayout) {
      layers = [(t) => wall.wall(width, t)]
      workers.layout([...(lobby?.spots ?? []), ...(project?.grid.spots ?? [])])
      if (lobby) layers.push(gridLayer(lobby, width, workers))
      for (const { art, theme, sprites } of thumbnails)
        layers.push((t) => thumbnail(art, theme, t, sprites))
      projectLayer = undefined
      if (project) {
        const { backdrop, theme, grid } = project
        layers.push((t) => workshop(backdrop, width, theme, t))
        cat.layout({ width, height: grid.height, spots: grid.spots, loungeY: grid.loungeY })
        projectLayer = gridLayer(grid, width, workers, theme)
      }
    },
    needsFront() {
      return !!frame?.front
    },
    workerFrame(id: string) {
      return workers.frame(id)
    },
    pet(x: number, y: number) {
      if (!bounds || !(x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom))
        return false
      cat.pet()
      return true
    },
    draw(now: number) {
      frame = projectLayer && cat.advance(now)
      workers.advance(now, frame)
      for (const paint of layers) paint(tick)
      bounds = projectLayer?.(tick, frame)
      tick++
    },
    reset() {
      // 释放旧房间的画布和工位，保留全局时钟以延续墙面和角色动画的相位。
      layers = []
      projectLayer = bounds = frame = undefined
      ;({ cat, workers } = actors())
    }
  }
}
