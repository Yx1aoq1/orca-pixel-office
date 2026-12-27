import { catPaths, keys, type CatRoom, type Point } from './cat-paths'
import type { DeskSpot } from './scene'

type Home = 'sleep' | 'watch' | 'groom' | 'stretch'
type Visit = 'peek' | 'rub' | 'tease' | 'nap' | 'puff' | 'type'
type Pose = Home | Visit | 'eat' | 'drink' | 'lick' | 'walk' | 'sniff' | 'sit' | 'stalk' | 'pounce' | 'spark' | 'crouch' | 'jump' | 'land'
type Step = {
  pose: Pose
  to: Point
  duration: number
  face?: number
  arc?: number
  front?: boolean
  play?: Point & { compact: boolean }
}
export type CatFrame = Point & {
  pose: Pose
  z: number
  direction: number
  vertical: boolean
  front: boolean
  time: number
  progress: number
  purr: number
  targetId?: string
  kibble: number
  wand: number
  wandBase?: Point
}

function leaving(spot: DeskSpot) {
  return spot.motion?.depart || spot.motion?.crew
}

function canTease(spot: DeskSpot) {
  return spot.sprite.state === 'idle' || spot.sprite.state === 'completed'
}

function visit(spot: DeskSpot): Visit[] {
  const { state, urgent } = spot.sprite
  if (state === 'failed' || state === 'blocked' || (state === 'waiting' && urgent)) return ['puff']
  if (state === 'working') return ['peek', 'nap']
  return canTease(spot) ? ['rub', 'tease'] : ['rub']
}

export function createCat(rng: () => number = Math.random) {
  let room: CatRoom
  let map: ReturnType<typeof catPaths>
  let previous: number | undefined
  let time = 0
  let elapsed = 0
  let busy = 0
  const windDown = 0.45
  let kibble = 1
  let purr = 0
  let direction = -1
  let position: Point
  let start: Point
  let z = 0
  let startZ = 0
  let targetId: string | undefined
  let lastId: string | undefined
  let escape: Point | undefined
  let yielding = false
  let steps: Step[] = []
  const cooldown = new Map<Pose, number>()
  const between = (min: number, max: number) => min + rng() * (max - min)
  const ready = (pose: Pose) => time >= (cooldown.get(pose) ?? 0)
  const pick = <T>(choices: T[]) => choices[Math.floor(rng() * choices.length)]

  function pause(pose: Pose, duration: number, face?: number, front?: boolean) {
    steps.push({ pose, duration, to: steps.at(-1)?.to ?? position, face, front })
  }
  function walk(path: Point[], speed = 34) {
    for (const to of path) {
      const from = steps.at(-1)?.to ?? position
      const distance = Math.abs(to.x - from.x) + Math.abs(to.y - from.y)
      if (distance) steps.push({ pose: 'walk', duration: distance / speed, to })
    }
  }
  function leap(to: Point, front = false) {
    pause('crouch', 0.36, to.x, front)
    steps.push({ pose: 'jump', to, duration: 0.62, arc: front ? 10 : 13, front })
    pause('land', 0.26, undefined, front)
  }

  function chooseVisit() {
    if (!map) return false
    const candidates = []
    for (const spot of room.spots) {
      if (leaving(spot)) continue
      const side = map.beside(spot)
      if (!side) continue
      const choices = visit(spot).filter(ready)
      if (choices.length) candidates.push({ spot, side, choices, weight: choices[0] === 'puff' ? 4 : 1 })
    }
    const options = candidates.length > 1 ? candidates.filter(c => c.spot.id !== lastId) : candidates
    if (!options.length) return false
    let roll = rng() * options.reduce((sum, c) => sum + c.weight, 0)
    const { spot, side: usual, choices } = options.find(c => (roll -= c.weight) < 0)!
    const pose = choices.includes('peek') && ready('type') && rng() < 0.035 ? 'type' : pick(choices)
    const play = pose === 'tease' ? map.tease(spot) : undefined
    if (pose === 'tease' && !play) return false
    const side = play?.side ?? usual
    if (pose === 'nap') side.y += 2
    const path = map.route(position, side)
    if (!path) return false
    const duration = between(8, 18)
    targetId = spot.id
    lastId = spot.id
    walk(path, pose === 'puff' ? 52 : 34)
    if (pose === 'type') {
      escape = side
      leap(keys(spot), true)
      pause('type', duration, spot.x, true)
      leap(side, true)
    } else if (play) {
      steps.push({ pose, to: side, duration, play: { x: spot.x, y: spot.y, compact: play.compact } })
    } else pause(pose, duration, spot.x)
    cooldown.set(pose, time + duration + (pose === 'type' ? 300 : 18))
    return true
  }

  function plan() {
    if (!map) return
    const choice = rng()
    if (choice >= 0.4 && choice < 0.48 && ready('eat')) {
      const duration = between(8, 13.5)
      walk(map.route(position, map.eat)!)
      pause('eat', duration * 0.55, map.bowls.food.x)
      walk(map.route(map.eat, map.drink)!, 20)
      pause('drink', duration * 0.25, map.bowls.water.x)
      pause('lick', duration * 0.2, map.bowls.water.x)
      return
    }
    if (choice < 0.4 && !room.spots.some(leaving)) {
      const roll = rng()
      if (roll < 0.72 && chooseVisit()) return
      if (roll < 0.86 && ready('sniff')) {
        walk(map.route(position, map.plant)!)
        pause('sniff', between(2, 4), map.plant.x - 1)
        walk(map.route(map.plant, map.launch)!)
        leap(map.cushion)
        pause('sit', between(10, 20))
        leap(map.launch)
        cooldown.set('sniff', time + 55)
        return
      }
      if (ready('stalk')) {
        walk(map.route(position, map.stalk)!)
        pause('stalk', 1.5, map.dust.x)
        steps.push({ pose: 'pounce', duration: 0.6, to: map.dust, arc: 5 })
        pause('spark', 0.85)
        cooldown.set('stalk', time + 32)
        return
      }
    }
    const quiet: Home[] = ['sleep', 'sleep', 'sleep', 'watch', 'watch', 'watch', 'stretch', 'groom', 'groom']
    const pose = pick(quiet.filter(ready))
    const duration = pose === 'sleep' ? between(25, 45) : pose === 'watch' ? between(10, 20)
      : pose === 'stretch' ? between(2, 3) : between(6, 10)
    if (pose === 'stretch' || pose === 'groom') walk(map.route(position, map[pose])!)
    pause(pose, duration, map.bed.x - 1)
    cooldown.set(pose, time + duration + 12)
  }

  function interrupt() {
    const elevated = steps[0]?.front && escape && (z > 0 || position.x !== escape.x)
    steps = []
    start = position
    busy = elapsed = purr = 0
    startZ = z
    // 在空中接到撤场信号，从当前高度续接下落曲线，不能回放起跳帧。
    if (elevated && escape) {
      if (!z) pause('crouch', 0.15, escape.x, true)
      steps.push({ pose: 'jump', to: escape, duration: 0.38, arc: z ? 2 : 8, front: true })
      pause('land', 0.12, undefined, true)
    }
    targetId = escape = undefined
  }

  function avoidCart(row: number) {
    if (!map) return
    if (targetId || !steps[0]?.front) interrupt()
    yielding = true
    purr = 0
    const from = steps.at(-1)?.to ?? position
    // 推车到达前先退出整条车道，车上载荷覆盖到桌后，车轮最远到 y + 26。
    if (from.y <= row - 26 || from.y >= row + 41) return
    const above = { x: from.x, y: row - 26 }
    const below = { x: from.x, y: row + 41 }
    const refuge = from.y > row && map.clear(from, below) ? below : above
    const path = map.route(from, refuge) ?? map.route(from, map.bed)
    if (path) walk(path, 108)
  }

  function layout(next: CatRoom) {
    const old = map
    const changed = room && (room.width !== next.width || room.loungeY !== next.loungeY ||
      room.spots.length !== next.spots.length || room.spots.some((spot, i) =>
        spot.x !== next.spots[i].x || spot.y !== next.spots[i].y))
    room = next
    map = catPaths(room)
    if (!map) {
      previous = undefined
      return
    }
    if (!old) {
      start = position = map.bed
      steps = []
      targetId = escape = undefined
      yielding = false
      busy = z = startZ = purr = elapsed = 0
      kibble = 1
      pause('sleep', between(25, 45))
      cooldown.set('sleep', time + steps[0].duration + 12)
    } else if (changed) {
      // 家具整体随布局移动时保留窝内和沙发上的动作进度。
      if (!targetId && !yielding && position.y >= old.aisle && steps.every(s => s.to.y >= old.aisle)) {
        const dx = map.bed.x - old.bed.x
        const dy = map.bed.y - old.bed.y
        const shift = (p: Point) => ({ x: p.x + dx, y: p.y + dy })
        position = shift(position)
        start = shift(start)
        for (const step of steps) step.to = shift(step.to)
      } else {
        if (escape && steps[0]?.front) {
          const desk = room.spots.find(s => s.id === targetId)
          escape = (desk && map.beside(desk)) ?? map.reflow(escape)
        }
        interrupt()
        if (!steps.length) start = position = map.reflow(position) ?? map.bed
      }
    }
  }

  function advance(now: number): CatFrame | undefined {
    if (!map) return
    let dt = Math.min(0.25, Math.max(0, now - (previous ?? now)) / 1000)
    previous = now
    time += dt
    if (targetId) {
      const spot = room.spots.find(s => s.id === targetId)
      const playing = steps[0]?.pose === 'tease'
      const cart = playing && room.spots.find(s => s.y === spot?.y && leaving(s))
      if (!spot || (cart && cart.motion?.crew) || (leaving(spot) && !playing)) interrupt()
      else if (steps.at(-1)?.pose === 'tease') {
        // 一次状态抖动不收杆。撤场不等待防抖，在推车入场前完成收杆和避让。
        busy = canTease(spot) ? 0 : busy + dt
        if (cart || busy >= windDown) {
          if (playing) {
            steps[0].duration = Math.min(steps[0].duration, elapsed + windDown)
            purr = 0
          } else interrupt()
        }
      }
    }
    if (purr > 0) {
      const held = Math.min(purr, dt)
      purr -= held
      dt -= held
    }
    while (true) {
      if (!steps.length) {
        targetId = escape = undefined
        busy = 0
        if (yielding && room.spots.some(leaving)) pause('watch', 0.3)
        else {
          yielding = false
          const home = map.route(position, map.bed)
          if (!home) pause('watch', 0.5)
          else if (home.length) walk(home)
          else plan()
        }
      }
      // 逐段检查，防止在同一帧经过拐点后走入已经有车的下一排。
      if (!yielding) {
        const end = steps[0].to.y
        const cart = room.spots.find(s => leaving(s) &&
          Math.max(position.y, end) > s.y - 26 && Math.min(position.y, end) < s.y + 41)
        if (cart && steps[0].pose !== 'tease') {
          avoidCart(cart.y)
          continue
        }
      }
      const step = steps[0]
      const used = Math.min(dt, step.duration - elapsed)
      elapsed += used
      dt -= used
      const progress = elapsed / step.duration
      const { to, pose, arc = 0, front = false } = step
      position = {
        x: start.x + (to.x - start.x) * progress,
        y: start.y + (to.y - start.y) * progress
      }
      z = startZ * (1 - progress) + 4 * arc * progress * (1 - progress)
      const gaze = pose === 'watch' || pose === 'sit'
        ? room.spots.find(s => !leaving(s) && s.sprite.state === 'working')?.x
        : undefined
      direction = Math.sign((gaze ?? step.play?.x ?? step.face ?? to.x) - start.x) || direction
      if (pose === 'eat') kibble = 1 - progress
      else if (!ready('eat')) kibble = Math.min(1, kibble + used / 60)
      if (progress < 1) {
        const wand = pose === 'tease' ? Math.min(1, elapsed / windDown, (step.duration - elapsed) / windDown) : 0
        const hop = (elapsed % 2.6 - 1.8) / 0.45
        const lift = hop > 0 && hop < 1 ? 16 * hop * (1 - hop) * wand : 0
        // 走到侧缝再随伸杆斜向桌前角挪两格，收杆时原路退回，行走路径保持不变。
        const lean = step.play?.compact ? wand : 0
        return {
          x: position.x + direction * 2 * lean, y: position.y + lean,
          wandBase: step.play, pose, z: z + lift, direction, front, vertical: pose === 'walk' && start.x === to.x,
          time, progress, purr, targetId, wand, kibble
        }
      }
      if (pose === 'lick') cooldown.set('eat', time + 150)
      start = position = to
      elapsed = startZ = z = 0
      steps.shift()
    }
  }

  return {
    layout, advance,
    pet() {
      if (!yielding) purr = 1.65
    }
  }
}
