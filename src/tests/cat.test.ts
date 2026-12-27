import { assert, test } from 'orca/testing'
import { beamFrame, departure } from '../pixel/beam'
import { createCat, type CatFrame } from '../pixel/cat'
import { drawCat } from '../pixel/cat-art'
import { catPaths, keys, type CatRoom, type Point } from '../pixel/cat-paths'
import { assign, type Sprite } from '../pixel/characters'
import { deskCell, deskStride, floorSize, projectColumns, wallHeight } from '../pixel/layout'
import { painter } from '../pixel/painter'
import { createScene, type SceneLayout } from '../pixel/scene'

function room(viewport = 320, rows = 1, states: Sprite['state'][] = []) {
  const width = viewport / 2 - 6
  const columns = projectColumns(viewport)
  const size = floorSize(rows, (rows * deskStride + 70) * 2, width)
  const sprites: Sprite[] = Array.from({ length: rows * columns }, (_, i) => ({
    id: 'worker-' + i,
    bot: false,
    family: 'codex',
    avatar: 'sol',
    state: states[i] ?? 'working',
    action: 'coding',
    needsCount: 0
  }))
  const looks = assign(sprites)
  const spots = sprites.map((sprite, i) => {
    const row = Math.floor(i / columns)
    const column = i % columns
    return {
      id: sprite.id, sprite, look: looks[i], linked: true, row, column,
      x: deskCell(width, columns, column, false).x, y: row * deskStride + 39
    }
  })
  return { width, columns, height: size.height, loungeY: size.lounge!, spots }
}

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function simulate(layout: CatRoom, rng: () => number) {
  const cat = createCat(rng)
  cat.layout(layout)
  let now = 0
  let frame = cat.advance(now)!
  return {
    cat,
    get now() { return now },
    get frame() { return frame },
    next(ms = 50) {
      now += ms
      frame = cat.advance(now)!
      return frame
    },
    until(match: (f: CatFrame) => boolean, maxMs = 180_000) {
      const end = now + maxMs
      while (!match(frame) && now < end) this.next()
      assert.ok(match(frame), '模拟时限内未出现指定动作，最后一帧 ' + JSON.stringify(frame))
      return frame
    }
  }
}

type Pixel = { x: number; y: number; w: number; h: number; color: string }

function checkPixel(p: Pixel, width: number, height: number, label: string) {
  assert.ok([p.x, p.y, p.w, p.h].every(Number.isFinite), label + ' 含非有限坐标')
  assert.ok(p.x >= 0 && p.y >= 0 && p.w > 0 && p.h > 0 &&
    p.x + p.w <= width && p.y + p.h <= height, label + ' 越界 ' + JSON.stringify(p))
}

// 模拟 Canvas 的平移和清屏，按实际绘制顺序记录像素，而非对绘图方法打空桩。
function surface(width: number, height: number, label: string) {
  let x = 0, y = 0
  const stack: Point[] = []
  const pixels: Pixel[] = []
  const ctx = {
    canvas: { width, height },
    fillStyle: '',
    globalAlpha: 1,
    save() { stack.push({ x, y }) },
    restore() { ({ x, y } = stack.pop()!) },
    translate(dx: number, dy: number) { x += dx; y += dy },
    clearRect() { pixels.length = 0 },
    fillRect(left: number, top: number, w: number, h: number) {
      const p = { x: x + left, y: y + top, w, h, color: this.fillStyle }
      checkPixel(p, width, height, label)
      pixels.push(p)
    }
  }
  return { art: painter(ctx as unknown as CanvasRenderingContext2D), pixels }
}

function stage(layout: CatRoom & { columns: number }, rng: () => number) {
  const { width, height } = layout
  const wall = surface(width, wallHeight, '墙面')
  const backdrop = surface(width, wallHeight, '项目室背景')
  const floor = surface(width, height, '地面')
  const front = surface(width, height, '前景')
  const layers: SceneLayout = {
    width, wall: wall.art, thumbnails: [],
    project: {
      backdrop: backdrop.art, theme: 'board',
      grid: { ...layout, art: floor.art, acquireFront: () => front.art }
    }
  }
  const scene = createScene(rng)
  scene.layout(layers)
  return {
    scene, layers, floor: floor.pixels, front: front.pixels,
    draw(now: number) {
      wall.pixels.length = backdrop.pixels.length = floor.pixels.length = 0
      scene.draw(now)
    }
  }
}

function catPixels(pixels: Pixel[]) {
  // 猫的投影是绘制猫体和粒子的第一条指令，前景是否启用由场景调度决定。
  const index = pixels.findIndex(p => p.color === '#0609174d')
  return index < 0 ? [] : pixels.slice(index)
}

test('2、3、4 列三排项目室内，连接休息区与每个工位的走线全程避障', () => {
  for (const viewport of [280, 320, 520]) {
    const layout = room(viewport, 3)
    const map = catPaths(layout)
    assert.ok(map)
    const x = Math.floor(layout.width / 2) - 46, y = layout.loungeY
    // 以可见家具边缘为碰撞依据，独立于 catPaths.clear 的阻挡判断。
    const obstacles = [
      { left: x + 8, right: x + 53, top: y + 3, bottom: y + 21, name: '沙发' },
      { left: x + 31, right: x + 61, top: y + 17, bottom: y + 27, name: '茶几' },
      { left: x + 77, right: x + 87, top: y + 1, bottom: y + 17, name: '盆栽' },
      ...layout.spots.map(spot => ({
        left: spot.x - 20, right: spot.x + 19, top: spot.y - 23, bottom: spot.y + 15, name: spot.id
      }))
    ]
    const anchors = [
      map.bed, map.stretch, map.groom, map.plant, map.launch, map.stalk, map.dust,
      ...layout.spots.map(spot => {
        const side = map.beside(spot)
        assert.ok(side, viewport + 'px ' + spot.id + ' 缺少地面锚点')
        return side
      })
    ]
    for (const from of anchors) for (const to of anchors) {
      const path = map.route(from, to)
      const name = viewport + 'px ' + JSON.stringify({ from, to })
      assert.ok(path, name + ' 不连通')
      assert.deepEqual(path.at(-1) ?? from, to)
      let a = from
      for (const b of path) {
        assert.ok(a.x === b.x || a.y === b.y, name + ' 路段斜穿')
        const left = Math.min(a.x, b.x) - 5, right = Math.max(a.x, b.x) + 4
        const top = Math.min(a.y, b.y) - 2, bottom = Math.max(a.y, b.y)
        assert.ok(left >= 0 && right < layout.width && top >= 0 && bottom < layout.height, name + ' 越界')
        for (const o of obstacles)
          assert.ok(right < o.left || left > o.right || bottom < o.top || top > o.bottom,
            name + ' 穿过' + o.name + ' ' + JSON.stringify({ a, b }))
        a = b
      }
    }
  }
})

function checkRoundTrip(sim: ReturnType<typeof simulate>, ground: Point, elevated: Point) {
  for (const [start, end] of [[ground, elevated], [elevated, ground]]) {
    const crouch = sim.until(f => f.pose === 'crouch')
    assert.deepEqual({ x: crouch.x, y: crouch.y, z: crouch.z }, { ...start, z: 0 })
    sim.until(f => f.pose === 'jump')
    const arc: number[] = []
    while (sim.frame.pose === 'jump') {
      const { x, y, z, progress } = sim.frame
      assert.ok(Math.abs(x - (start.x + (end.x - start.x) * progress)) < 1e-8)
      assert.ok(Math.abs(y - (start.y + (end.y - start.y) * progress)) < 1e-8)
      if (progress > 0) {
        assert.ok(z > 0, '起跳后应高于平面')
        arc.push(z / (progress * (1 - progress)))
      }
      sim.next()
    }
    assert.ok(arc.length >= 5)
    assert.ok(arc.every(a => Math.abs(a - arc[0]) < 1e-7), '高度须沿抛物线上升及下降')
    assert.equal(sim.frame.pose, 'land')
    assert.deepEqual({ x: sim.frame.x, y: sim.frame.y, z: sim.frame.z }, { ...end, z: 0 })
  }
  sim.until(f => f.pose === 'walk')
  assert.equal(sim.frame.z, 0)
}

test('上沙发从相邻地面起跳，沿抛物线落座，再跳回地面行走', () => {
  const layout = room()
  const map = catPaths(layout)!
  // 固定种子覆盖闻盆栽之后上沙发的自然动作。
  const sim = simulate(layout, seeded(18))
  sim.until(f => f.pose === 'sniff', 900_000)
  checkRoundTrip(sim, map.launch, map.cushion)
})

test('踩键盘从目标工位旁起跳，离开桌面时先跳回原地面锚点', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.02)
  const visit = sim.until(f => !!f.targetId)
  const spot = layout.spots.find(s => s.id === visit.targetId)!
  checkRoundTrip(sim, catPaths(layout)!.beside(spot)!, keys(spot))
})

test('踩键盘时前景绘制的双爪实际像素落在键盘面，远离 Worker 头顶', () => {
  const layout = room()
  const rng = () => 0.02
  const sim = simulate(layout, rng)
  const stageView = stage(layout, rng)
  stageView.draw(0)
  sim.until(f => f.pose === 'type')
  const spot = layout.spots.find(s => s.id === sim.frame.targetId)!
  const { x, y } = spot
  const point = keys(spot)
  assert.ok(point.x >= x - 6 && point.x <= x + 6 && point.y >= y + 4 && point.y <= y + 6)
  for (let now = 50; now <= sim.now; now += 50) stageView.draw(now)
  const strides = new Set<string>()
  while (sim.frame.pose === 'type') {
    stageView.draw(sim.now)
    assert.equal(stageView.scene.needsFront(), true)
    assert.equal(catPixels(stageView.floor).length, 0)
    const keyboard = stageView.floor.find(p => p.x === x - 6 && p.y === y + 4 && p.w === 13 && p.h === 3)
    assert.ok(keyboard, '桌面上必须实际画出键盘')
    // 最低两排的深色 2×1 像素是圆爪的底缘，覆盖抬爪、放爪和交替移位。
    const feet = catPixels(stageView.front).filter(p =>
      p.color === '#0c0e19' && p.w === 2 && p.h === 1 && p.y >= y + 4)
    assert.equal(feet.length, 2, '须能从前景辨识两只猫爪')
    for (const p of feet) {
      assert.ok(p.x >= keyboard.x && p.x + p.w <= keyboard.x + keyboard.w &&
        p.y >= keyboard.y && p.y + p.h <= keyboard.y + keyboard.h,
      '爪底未踩在键盘表面 ' + JSON.stringify(p))
      assert.ok(p.y >= y && p.y - (y - 10) >= 14, '爪底应远离 Worker 头顶')
    }
    strides.add(JSON.stringify(feet))
    sim.next()
  }
  assert.ok(strides.size >= 3, '应覆盖交替抬爪')
})

test('重复同一时间戳绘制不移动，后台返回的 10 秒间隔受单帧上限约束', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.02)
  const moving = sim.until(f => f.pose === 'walk' && f.progress > 0.25 && f.progress < 0.4)
  assert.deepEqual(sim.next(0), moving)
  const later = sim.next(10_000)
  assert.ok(later.time > moving.time && later.time - moving.time <= 0.250001)
  assert.ok(Math.hypot(later.x - moving.x, later.y - moving.y) <= 13.000001)

  const a = stage(layout, () => 0.02), b = stage(layout, () => 0.02)
  for (let t = 0; t <= sim.now - 10_000; t += 50) {
    a.draw(t)
    b.draw(t)
  }
  const mark = catPixels(a.floor)[0]
  assert.ok(mark)
  for (let i = 0; i < 20; i++) {
    a.draw(sim.now - 10_000)
    assert.deepEqual(catPixels(a.floor)[0], mark)
  }
  a.draw(sim.now)
  b.draw(sim.now - 9750)
  assert.deepEqual(catPixels(a.floor), catPixels(b.floor))
})

test('长时节奏以休息区静息为主，多 Worker 之间轮访，键盘彩蛋有分钟级间隔', () => {
  const layout = room(520, 1, ['working', 'working', 'failed', 'completed'])
  const simulatedSeconds = 14_400
  const sim = simulate(layout, seeded(61))
  const visited: string[] = []
  const typeStarts: number[] = []
  let stationary = 0
  for (let i = 0; i < simulatedSeconds * 5; i++) {
    const prev = sim.frame
    const f = sim.next(200)
    const feeding = f.pose === 'eat' || f.pose === 'drink' || f.pose === 'lick'
    if (f.y >= layout.loungeY && f.z === 0 && f.x === prev.x && f.y === prev.y && !f.targetId && !feeding)
      stationary++
    if (f.targetId && f.targetId !== prev.targetId) visited.push(f.targetId)
    if (f.pose === 'type' && prev.pose !== 'type') typeStarts.push(f.time)
  }
  const fraction = stationary / (simulatedSeconds * 5)
  assert.ok(fraction >= 0.5 && fraction <= 0.7, '休息区静息占比 ' + fraction)
  assert.equal(new Set(visited).size, layout.spots.length)
  const consecutive = visited.filter((id, i) => id === visited[i - 1]).length
  assert.ok(consecutive <= visited.length * 0.05, '连续拜访同一 Worker ' + consecutive + '/' + visited.length)
  assert.ok(typeStarts.length >= 2, '长时模拟须观察到至少两次踩键盘')
  for (let i = 1; i < typeStarts.length; i++) {
    assert.ok(typeStarts[i] - typeStarts[i - 1] >= 300, '踩键盘间隔 ' + (typeStarts[i] - typeStarts[i - 1]))
  }
})

test('同样有空的候选工位中，异常 Worker 获得更高的拜访权重', () => {
  const layout = room(520, 1, ['working', 'failed', 'working', 'working'])
  const totals = new Map<string, number>()
  // 均匀扫描随机输入，固定其余决策，独立比较首次拜访以排除轮换和冷却。
  for (let i = 0; i < 40; i++) {
    const rolls = [0.02, 0.02, 0.02, (i + 0.5) / 40]
    const sim = simulate(layout, () => rolls.shift() ?? 0.5)
    const id = sim.until(f => !!f.targetId).targetId!
    totals.set(id, (totals.get(id) ?? 0) + 1)
  }
  assert.equal(totals.size, layout.spots.length)
  const failed = totals.get(layout.spots[1].id)!
  assert.ok(layout.spots.filter(s => s.sprite.state !== 'failed').every(s => failed > totals.get(s.id)!))
})

test('已开始的工位互动不因 Worker 状态逐帧闪烁被重选', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.02)
  const initial = sim.until(f => f.pose === 'type')
  const spot = layout.spots.find(s => s.id === initial.targetId)!
  for (let i = 0; i < 40; i++) {
    spot.sprite.state = i % 2 ? 'failed' : 'working'
    const f = sim.next()
    assert.equal(f.pose, initial.pose)
    assert.equal(f.targetId, initial.targetId)
    assert.equal(f.x, initial.x)
    assert.equal(f.y, initial.y)
  }
  assert.ok(sim.frame.progress > initial.progress)
})

test('踩键盘期间目标从房间消失时立即放弃互动并退出旧落点', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.02)
  const typing = sim.until(f => f.pose === 'type')
  const spots = layout.spots.filter(s => s.id !== typing.targetId)
  sim.cat.layout({ ...layout, spots })
  assert.equal(sim.next().targetId, undefined)
  const walking = sim.until(f => f.pose === 'walk', 3000)
  assert.equal(walking.z, 0)
  assert.ok(Math.hypot(walking.x - typing.x, walking.y - typing.y) > 15)
  for (let i = 0; i < 240; i++) assert.notEqual(sim.next().targetId, typing.targetId)
})

test('半空或落键后遇真实撤场时放弃互动，整段车程不与推车或载荷重叠', () => {
  for (const startPose of ['jump', 'type']) {
    const layout = room(320, 2)
    const sim = simulate(layout, () => 0.02)
    const interrupted = sim.until(f => f.pose === startPose && f.front && f.progress >= 0.4)
    const spot = layout.spots.find(s => s.id === interrupted.targetId)!
    const fx = departure(sim.now, spot.x, layout.width)
    let crewFrames = 0
    let landed = false
    for (let t = sim.now; t < fx.start + fx.duration; t += 25) {
      const motion = beamFrame(fx, t)
      Object.assign(spot, { motion })
      const f = sim.next(t - sim.now)
      assert.equal(f.targetId, undefined)
      if (startPose === 'jump' && t === fx.start)
        assert.deepEqual({ x: f.x, y: f.y, z: f.z },
          { x: interrupted.x, y: interrupted.y, z: interrupted.z }, '半空打断须从当前姿态接续下落')
      if (f.pose === 'land' && f.z === 0) landed = true
      if (!motion.crew) continue
      assert.ok(landed, '推车入场之前须跳回地面')
      crewFrames++
      // 车手与车轮包络独立按画面取值，载荷含抬升后的桌面。
      const cart = { left: motion.cartX - 36, right: motion.cartX + 23,
        top: spot.y + (motion.carrying ? -23 : 2), bottom: spot.y + 27 }
      const body = drawCat(() => {}, f)
      assert.ok(body.right <= cart.left || body.left >= cart.right ||
        body.bottom <= cart.top || body.top >= cart.bottom,
      '猫与撤场推车重叠 ' + JSON.stringify({ startPose, t: t - fx.start, f, cart, body }))
    }
    assert.ok(crewFrames > 20)
  }
})

test('休息区空间不足时不生成猫路径，场景仍在画布内绘制且不能撸猫', () => {
  const regular = room(280, 2)
  const layout = { ...regular, height: regular.height, loungeY: undefined }
  assert.equal(catPaths(layout), undefined)
  const cat = createCat(() => 0.02)
  cat.layout(layout)
  const view = stage(layout, () => 0.02)
  for (const now of [0, 250, 10_000, 10_250]) {
    assert.equal(cat.advance(now), undefined)
    view.draw(now)
    assert.equal(catPixels(view.floor).length, 0)
    assert.equal(view.scene.needsFront(), false)
    assert.equal(view.scene.pet(layout.width / 2, layout.height - 5), false)
  }
})

test('280、320、520 px 下所有日常、互动和过渡姿态的像素坐标均有限且在画布内', () => {
  for (const viewport of [280, 320, 520]) {
    const layout = room(viewport, 2, ['working', 'working', 'failed', 'completed'])
    const seen = new Set<CatFrame['pose']>()
    for (const sim of [
      simulate(layout, seeded(7)),
      simulate(layout, () => 0.02),
      simulate(room(viewport, 2, Array(layout.spots.length).fill('completed')), visitRng(0.1))
    ]) {
      const { width, height } = layout
      for (let i = 0; i < 24_000; i++) {
        const f = sim.next(75)
        seen.add(f.pose)
        let count = 0
        drawCat((x, y, w, h, color) => {
          checkPixel({ x, y, w, h, color }, width, height, viewport + 'px ' + f.pose)
          count++
        }, f)
        assert.ok(count > 0)
      }
    }
    assert.deepEqual([...seen].sort(),
      ['sleep', 'watch', 'stretch', 'groom', 'sniff', 'sit', 'stalk', 'pounce', 'spark', 'walk',
        'peek', 'rub', 'nap', 'puff', 'type', 'crouch', 'jump', 'land',
        'eat', 'drink', 'lick', 'tease'].sort(),
    viewport + 'px 应覆盖全部姿态')
  }
})

test('点中猫体可触发爱心，粒子、地板和工位坐标不拦截点击', () => {
  const layout = room()
  const view = stage(layout, () => 0.02)
  const bed = catPaths(layout)!.bed
  view.draw(0)
  assert.equal(view.scene.pet(Number.NaN, 10), false)
  assert.equal(view.scene.pet(Number.NaN, bed.y - 3), false)
  assert.equal(view.scene.pet(bed.x, bed.y - 17), false)
  assert.equal(view.scene.pet(5, layout.height - 5), false)
  assert.equal(view.scene.pet(layout.spots[0].x, layout.spots[0].y), false)
  assert.equal(catPixels(view.floor).some(p => p.color === '#ff92b7' && p.y < bed.y - 8), false)
  assert.equal(view.scene.pet(bed.x, bed.y - 3), true)
  view.draw(0)
  assert.ok(catPixels(view.floor).filter(p => p.color === '#ff92b7' && p.y < bed.y - 8).length >= 10)
})

test('reset 在隐藏和切房时释放前景与点击状态，重开后从新窝开始', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.02)
  const typing = sim.until(f => f.pose === 'type')
  const view = stage(layout, () => 0.02)
  for (let t = 0; t <= sim.now; t += 50) view.draw(t)
  assert.equal(view.scene.needsFront(), true)
  assert.equal(view.scene.pet(typing.x, typing.y - 5), true)
  view.scene.reset()
  assert.equal(view.scene.needsFront(), false)
  assert.equal(view.scene.pet(typing.x, typing.y - 5), false)
  view.draw(sim.now + 10_000)
  assert.equal(view.floor.length, 0)
  view.scene.layout({ ...view.layers, project: undefined })
  view.draw(sim.now + 10_050)
  assert.equal(view.scene.pet(typing.x, typing.y - 5), false)
  const next = room(520)
  const replacement = stage(next, () => 0.02)
  view.scene.layout(replacement.layers)
  view.draw(sim.now + 10_100)
  const bed = catPaths(next)!.bed
  assert.equal(view.scene.needsFront(), false)
  assert.equal(view.scene.pet(typing.x, typing.y - 5), false)
  assert.equal(view.scene.pet(bed.x, bed.y - 3), true)
})

// 固定首次拜访的目标和动作。随机源耗尽后保持固定值，便于复现后续帧。
function visitRng(columnRoll: number) {
  const rolls = [0.02, 0.02, 0.02, columnRoll, 0.9]
  return () => rolls.shift() ?? 0.5
}

function intersects(a: Omit<Pixel, 'color'>, b: Omit<Pixel, 'color'>) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

test('两排和三排最小地板完整呈现碗垫，猫能沿过道从窝拜访首排和次排', () => {
  for (const rows of [2, 3]) {
    const fixture = room(320, rows)
    const { height, lounge: loungeY } = floorSize(rows, 0, fixture.width)
    assert.equal(height, 68 * rows + 67)
    assert.equal(loungeY, 68 * rows + 18)
    const layout = { ...fixture, height, loungeY }
    const view = stage(layout, () => 0.5)
    view.draw(0)
    const x = Math.floor(layout.width / 2) - 46, y = loungeY!
    const boxes = [
      { x: x + 63, y: y + 42, w: 21, h: 5 },
      { x: x + 64, y: y + 39, w: 9, h: 2 },
      { x: x + 74, y: y + 39, w: 9, h: 2 }
    ]
    for (const b of boxes)
      assert.ok(view.floor.some(p => p.x === b.x && p.y === b.y && p.w === b.w && p.h === b.h))
    const visited = new Set<string>()
    for (const row of [0, 1]) {
      const target = layout.spots.find(spot => spot.row === row)!
      const sim = simulate(layout, visitRng((row * layout.columns + 0.5) / layout.spots.length))
      assert.ok(sim.frame.y > loungeY!)
      sim.until(f => f.pose === 'walk')
      while (sim.frame.pose === 'walk') {
        const { x, y } = sim.frame
        for (const spot of layout.spots)
          assert.equal(intersects({ x: x - 5, y: y - 2, w: 10, h: 3 },
            { x: spot.x - 20, y: spot.y - 23, w: 40, h: 39 }), false, '入排走线穿过 ' + spot.id)
        sim.next()
      }
      assert.equal(sim.frame.targetId, target.id)
      assert.ok(sim.frame.pose === 'peek' || sim.frame.pose === 'nap')
      visited.add(sim.frame.targetId!)
    }
    assert.equal(visited.size, 2)
  }
})

test('三档宽度全部九个列位的逗猫棒朝可用侧伸展，弧线、羽毛、小跳与爱心避开桌椅', () => {
  for (const viewport of [280, 320, 520]) {
    const layout = room(viewport, 1, ['completed', 'completed', 'completed', 'completed'])
    for (const [column, spot] of layout.spots.entries()) {
      const roll = (column + 0.5) / layout.columns
      const sim = simulate(layout, visitRng(roll))
      sim.until(f => f.pose === 'tease')
      assert.equal(sim.frame.targetId, spot.id)
      const side = Math.sign(sim.frame.x - spot.x)
      if (column === 0) assert.equal(side, 1)
      if (column === layout.columns - 1) assert.equal(side, -1)
      const view = stage(layout, visitRng(roll))
      for (let t = 0; t <= sim.now; t += 50) view.draw(t)
      let top = 0
      let feather = false
      const cup = { x: spot.x + 10, y: spot.y, w: 7, h: 5 }
      for (let i = 0; i < 120; i++) {
        if (i === 25) {
          const { x, y, z } = sim.frame
          assert.equal(view.scene.pet(x, y - z - 4), true)
          view.draw(sim.now)
          assert.ok(catPixels(view.floor).some(p => p.color === '#ff92b7' && p.w === 1 && p.h === 1))
          sim.cat.pet()
        }
        const f = sim.next()
        view.draw(sim.now)
        assert.equal(f.pose, 'tease')
        top = Math.max(top, f.z)
        for (const p of catPixels(view.floor)) {
          if (p.color === '#ef74ac') feather = true
          assert.equal(intersects(p, cup), false, viewport + 'px 第 ' + column + ' 列遮住咖啡杯 ' + JSON.stringify(p))
          // 工位按钮从 y - 28 开始，气泡占前 8 画布像素，名牌从按钮下方第 43 格开始。
          assert.ok(p.y >= spot.y - 20, viewport + 'px 覆盖工位原气泡')
          assert.ok(p.y + p.h <= spot.y + 15, viewport + 'px 覆盖名牌或胶囊')
          for (const neighbor of layout.spots.filter(other => other !== spot))
            assert.equal(intersects(p, { x: neighbor.x - 22, y: neighbor.y - 23, w: 44, h: 39 }),
              false, viewport + 'px 第 ' + column + ' 列与邻桌净空不足 2px ' + JSON.stringify(p))
        }
      }
      assert.ok(top >= 3.8 && top <= 4, '须有最高约 4px 的起跳')
      assert.ok(feather, '应能看到羽毛像素')
    }
  }
})

test('逗猫状态闪烁时继续逗猫，持续工作时收杆，撤场时立即开始收杆并在推车前避让', () => {
  for (const reason of ['working', 'departure']) {
    const layout = room(320, 1, ['idle'])
    const sim = simulate(layout, visitRng(0.1))
    sim.until(f => f.pose === 'tease' && f.wand === 1)
    const spot = layout.spots[0]
    for (let i = 0; i < 12; i++) {
      spot.sprite.state = i % 2 ? 'idle' : 'working'
      assert.equal(sim.next().wand, 1)
    }
    const fx = departure(sim.now, spot.x, layout.width)
    if (reason === 'working') {
      spot.sprite.state = 'working'
      for (let i = 0; i < 6; i++) assert.equal(sim.next().wand, 1)
    } else {
      Object.assign(spot, { motion: beamFrame(fx, sim.now) })
    }
    sim.until(f => f.wand < 1, reason === 'working' ? 250 : 50)
    sim.until(f => f.pose !== 'tease', 500)
    assert.equal(sim.frame.wand, 0)
    assert.equal(sim.frame.targetId, undefined)
    if (reason === 'departure') {
      for (let t = sim.now; t < fx.start + fx.duration; t += 50) {
        const motion = beamFrame(fx, t)
        Object.assign(spot, { motion })
        const f = sim.next(t - sim.now)
        assert.equal(f.targetId, undefined)
        if (!motion.crew) continue
        const body = drawCat(() => {}, f)
        assert.equal(intersects({ x: body.left, y: body.top, w: body.right - body.left, h: body.bottom - body.top },
          { x: motion.cartX - 36, y: spot.y + (motion.carrying ? -23 : 2), w: 59,
            h: motion.carrying ? 50 : 25 }), false, '撤场推车撞到黑猫')
      }
    }
  }
})

test('位置 B 用餐按吃粮、挪步、喝水、舔嘴进行并绘制对应粒子，饭后至少冷却 150 秒', () => {
  const layout = room()
  const sim = simulate(layout, () => 0.44)
  const view = stage(layout, () => 0.44)
  const x = Math.floor(layout.width / 2) - 46, y = layout.loungeY
  const grainPileDrawn = () => view.floor.some(p =>
    p.x === x + 76 && p.y === y + 37 && p.w === 5 && p.h === 2)
  view.draw(0)
  assert.equal(grainPileDrawn(), true)
  const eat = sim.until(f => f.pose === 'eat')
  assert.ok(eat.x > x + 78 && Math.abs(eat.x - (x + 78)) <= 8 && Math.abs(eat.y - (y + 39)) <= 2)
  const order: string[] = []
  const particles = new Set<string>()
  let low = 1
  for (let i = 0; i < 320; i++) {
    const f = sim.frame
    if (f.pose !== order.at(-1)) order.push(f.pose)
    if (f.pose === 'eat') low = Math.min(low, f.kibble)
    if (f.pose === 'drink') {
      assert.ok(f.x > x + 68 && Math.abs(f.x - (x + 68)) <= 8 && Math.abs(f.y - (y + 39)) <= 2)
    }
    drawCat((_, __, w, h, color) => {
      if (w === 1 && h === 1) particles.add(f.pose + ':' + color)
    }, f)
    const before = f.pose
    sim.next()
    if (before === 'lick' && sim.frame.pose !== 'lick') break
  }
  assert.deepEqual(order, ['eat', 'walk', 'drink', 'lick'])
  assert.ok(eat.kibble > 0.95 && low < 0.1)
  assert.ok(sim.frame.time - eat.time >= 8.5 && sim.frame.time - eat.time <= 14)
  for (const effect of ['eat:#ffcf75', 'drink:#a7e5ff', 'lick:#ff92b7']) assert.ok(particles.has(effect))
  for (let t = 250; t <= sim.now; t += 250) view.draw(t)
  assert.equal(grainPileDrawn(), false, '进食后的完整粮堆应从地板绘图中消失')
  const finished = sim.frame.time
  const refill = sim.until(f => f.pose === 'eat', 250_000)
  assert.ok(refill.time - finished >= 149.95)
})
