import { assert, test } from 'orca/testing'
import { beamFrame, departure } from '../pixel/beam'
import { assign, type Sprite } from '../pixel/characters'
import { deskCell, deskStride, floorSize, pixelScale, projectColumns, wallHeight } from '../pixel/layout'
import { painter } from '../pixel/painter'
import { createScene, type DeskSpot, type SceneLayout } from '../pixel/scene'
import { workerVariants, type WorkerVariant } from '../pixel/worker-anim'

type Rect = { x: number; y: number; w: number; h: number; color: string; alpha: number }

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

function makeSprite(id: string, overrides: Partial<Sprite> = {}): Sprite {
  return {
    id,
    bot: false,
    family: 'codex',
    avatar: 'sol',
    state: 'working',
    action: 'coding',
    needsCount: 0,
    ...overrides
  }
}

function captureDesk(
  sprite: Sprite,
  variant: WorkerVariant,
  elapsed: number,
  duration = 8000,
  wandSide = 0
) {
  const rects: Rect[] = []
  const stack: [number, number, number][] = []
  let x = 0,
    y = 0
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    save() {
      stack.push([x, y, this.globalAlpha])
    },
    restore() {
      ;[x, y, this.globalAlpha] = stack.pop()!
    },
    translate(dx: number, dy: number) {
      x += dx
      y += dy
    },
    fillRect(dx: number, dy: number, w: number, h: number) {
      rects.push({ x: x + dx, y: y + dy, w, h, color: this.fillStyle, alpha: this.globalAlpha })
    }
  }
  const look = assign([sprite])[0]
  painter(ctx as unknown as CanvasRenderingContext2D).desk(
    0,
    0,
    sprite,
    0,
    look,
    undefined,
    wandSide,
    { variant, elapsed, duration }
  )
  return {
    rects,
    colorAt(px: number, py: number) {
      return rects
        .filter((r) => r.alpha === 1 && px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h)
        .pop()?.color
    }
  }
}

function spriteForVariant(variant: WorkerVariant, bot = false): Sprite {
  if ((workerVariants.error as readonly string[]).includes(variant)) {
    return makeSprite('v-' + variant, { bot, state: 'failed', action: 'coding' })
  }
  if ((workerVariants.rest as readonly string[]).includes(variant)) {
    return makeSprite('v-' + variant, { bot, state: 'idle', action: 'thinking' })
  }
  if ((workerVariants.reading as readonly string[]).includes(variant)) {
    return makeSprite('v-' + variant, { bot, state: 'working', action: 'reading' })
  }
  return makeSprite('v-' + variant, { bot, state: 'working', action: 'coding' })
}

function buildRoom(viewport: number, sprites: Sprite[]) {
  const width = viewport / 2 - 6
  const columns = projectColumns(viewport)
  const rows = Math.max(1, Math.ceil(sprites.length / columns))
  const size = floorSize(rows, (rows * deskStride + 70) * 2, width)
  const looks = assign(sprites)
  const spots: DeskSpot[] = sprites.map((sprite, i) => {
    const row = Math.floor(i / columns)
    const column = i % columns
    return {
      id: sprite.id,
      sprite,
      look: looks[i],
      linked: true,
      row,
      column,
      x: deskCell(width, columns, column, false).x,
      y: row * deskStride + 39
    }
  })
  return { width, columns, height: size.height, loungeY: size.lounge, spots }
}

function surface(width: number, height: number) {
  let x = 0,
    y = 0
  const stack: { x: number; y: number }[] = []
  const ctx = {
    canvas: { width, height },
    fillStyle: '',
    globalAlpha: 1,
    save() {
      stack.push({ x, y })
    },
    restore() {
      ;({ x, y } = stack.pop()!)
    },
    translate(dx: number, dy: number) {
      x += dx
      y += dy
    },
    clearRect() {},
    fillRect() {}
  }
  return painter(ctx as unknown as CanvasRenderingContext2D)
}

function createRoomScene(
  sprites: Sprite[],
  seed = 42,
  viewport = 320
) {
  const room = buildRoom(viewport, sprites)
  const layout: SceneLayout = {
    width: room.width,
    wall: surface(room.width, wallHeight),
    thumbnails: [],
    project: {
      backdrop: surface(room.width, wallHeight),
      theme: 'board',
      grid: {
        ...room,
        art: surface(room.width, room.height),
        acquireFront: () => surface(room.width, room.height)
      }
    }
  }
  const scene = createScene(seeded(seed))
  scene.layout(layout)
  return { scene, room, layout }
}

const allVariants: WorkerVariant[] = [
  ...workerVariants.work,
  ...workerVariants.error,
  ...workerVariants.rest,
  ...workerVariants.reading
]

test('全部 12 种变体在 280/320/520px 宽度下严格落在工位安全包络内且背面显示器常驻', () => {
  const phases = [0, 0.15, 0.35, 0.55, 0.65, 0.75, 0.9]
  const duration = 8000

  for (const variant of allVariants) {
    const sprite = spriteForVariant(variant)
    for (const p of phases) {
      const { rects, colorAt } = captureDesk(sprite, variant, p * duration, duration)
      assert.ok(rects.length > 0, `${variant} 应有绘制像素`)

      // 背面显示器在全部 12 种变体下常驻不消失（tap 敲击时允许左移 1px 抖动）
      const hasMonitorAtRest = colorAt(-19, 0) === '#242b3b' && colorAt(-16, 0) === '#323a56'
      const hasMonitorShaken = variant === 'tap' && colorAt(-20, 0) === '#242b3b' && colorAt(-17, 0) === '#323a56'
      assert.equal(hasMonitorAtRest || hasMonitorShaken, true, `${variant}@${p} 背面显示器缺失`)

      for (const viewport of [280, 320, 520]) {
        const width = viewport / 2 - 6
        const columns = projectColumns(viewport)
        for (let col = 0; col < columns; col++) {
          const cell = deskCell(width, columns, col, false)
          const deskY = 39
          for (const r of rects) {
            assert.equal(
              [r.x, r.y, r.w, r.h].every(Number.isFinite),
              true,
              `${variant} 含非有限坐标`
            )
            assert.equal(r.w > 0 && r.h > 0, true, `${variant} 含非正尺寸`)
            assert.equal(
              (cell.x + r.x) * pixelScale >= cell.left &&
                (cell.x + r.x + r.w) * pixelScale <= cell.left + cell.span,
              true,
              `${variant}@${p} 在 ${viewport}px 第 ${col + 1} 列越出工位水平包络: x=${r.x}, w=${r.w}`
            )
            assert.equal(
              deskY + r.y >= 0 && deskY + r.y + r.h <= deskStride + 10,
              true,
              `${variant}@${p} 在 ${viewport}px 越出工位垂直包络: y=${r.y}, h=${r.h}`
            )
          }
        }
      }
    }
  }
})

test('compare 抽纸对照时手举独立白纸且纸堆同步减为 5 层，放回后恢复 6 层；alarm 与 stretch 举臂严格 2px 宽', () => {
  const compareSprite = spriteForVariant('compare')
  // 抽纸举起阶段 (p = 0.5 -> lift = 1)
  const lifted = captureDesk(compareSprite, 'compare', 4000, 8000)
  const whitePaper = lifted.rects.find(
    (r) => r.color === '#ffffff' && r.w === 9 && r.h === 7 && r.y < -6
  )
  assert.ok(whitePaper, 'compare 举纸阶段应绘制独立 9x7 白纸')
  for (const stackY of [4, 2, 0, -2, -4]) {
    assert.equal(lifted.colorAt(12, stackY), '#fff8dc', `纸堆第 y=${stackY} 层应保留`)
  }
  assert.notEqual(lifted.colorAt(12, -6), '#fff8dc', 'compare 抽纸后第 6 层应同步消失')

  // 放回阶段 (p = 0.05 -> lift = 0, p = 0.95 -> lift = 0)
  for (const elapsed of [400, 7600]) {
    const returned = captureDesk(compareSprite, 'compare', elapsed, 8000)
    for (const stackY of [4, 2, 0, -2, -4, -6]) {
      assert.equal(returned.colorAt(12, stackY), '#fff8dc', `放回后第 y=${stackY} 层应恢复`)
    }
    const strayPaper = returned.rects.find(
      (r) => r.color === '#ffffff' && r.w === 9 && r.y < -6
    )
    assert.equal(strayPaper, undefined, '放回后不应残留举起的白纸')
  }

  // alarm 与 stretch 举起的手臂像素宽度严格为 2px（不含 3px 粗臂）
  for (const [variant, elapsed] of [
    ['alarm', 2000],
    ['alarm', 4500],
    ['stretch', 4000]
  ] as const) {
    const { rects } = captureDesk(spriteForVariant(variant), variant, elapsed, 8000)
    const raisedArmRects = rects.filter(
      (r) => r.y < 0 && (r.color === '#dce6f7' || r.color === '#fde6c4')
    )
    assert.ok(raisedArmRects.length >= 4, `${variant}@${elapsed} 应绘制双侧举起手臂`)
    for (const arm of raisedArmRects) {
      assert.equal(arm.w, 2, `${variant}@${elapsed} 举起手臂宽度必须为 2px，实际 ${arm.w}px`)
    }
  }
})

test('同房间多工位错峰分配、同时间戳不推进、大跨度时间跳变钳制为 250ms', () => {
  const sprites = Array.from({ length: 6 }, (_, i) => makeSprite('w-' + i))
  const { scene } = createRoomScene(sprites, 101, 520)

  scene.draw(1000)
  const initial = sprites.map((s) => scene.workerFrame(s.id)!)
  assert.equal(initial.every(Boolean), true)
  const signatures = new Set(initial.map((f) => `${f.variant}:${Math.round(f.elapsed)}`))
  assert.ok(signatures.size > 1, '同状态同初始时间的多工位应错开相位或变体')

  // 相同时间戳重复 draw 不推进动画
  scene.draw(1000)
  const repeated = sprites.map((s) => scene.workerFrame(s.id)!)
  assert.deepEqual(repeated, initial)

  // 找到当前剩余时间大于 250ms 的工位，验证 10 秒大跳变被钳制在 250ms
  const candidate = sprites.find((s) => {
    const f = scene.workerFrame(s.id)!
    return f.elapsed + 250 < f.duration
  })!
  assert.ok(candidate, '应存在剩余时长超过 250ms 的工位')
  const beforeJump = scene.workerFrame(candidate.id)!
  scene.draw(11_000)
  const afterJump = scene.workerFrame(candidate.id)!
  assert.equal(afterJump.variant, beforeJump.variant)
  assert.equal(afterJump.elapsed - beforeJump.elapsed, 250)
})

test('长时模拟下主力动作占比处于 50%–70% 区间且多选组不连续重复上次穿插变体', () => {
  const groups = [
    { id: 'g-work', sprite: makeSprite('g-work', { state: 'working', action: 'coding' }), main: 'type' },
    { id: 'g-error', sprite: makeSprite('g-error', { state: 'failed', action: 'coding' }), main: 'alarm' },
    { id: 'g-rest', sprite: makeSprite('g-rest', { state: 'idle', action: 'thinking' }), main: 'swivel' }
  ] as const

  const { scene } = createRoomScene(
    groups.map((g) => g.sprite),
    202,
    520
  )

  const step = 200
  const totalSteps = 2500 // 500 秒
  const mainTime = new Map<string, number>()
  const lastSpecial = new Map<string, WorkerVariant | undefined>()
  const inSpecial = new Map<string, boolean>()

  for (let i = 0; i < totalSteps; i++) {
    scene.draw(i * step)
    for (const { id, main } of groups) {
      const f = scene.workerFrame(id)
      if (!f) continue
      if (f.variant === main) {
        mainTime.set(id, (mainTime.get(id) ?? 0) + step)
        inSpecial.set(id, false)
      } else {
        if (!inSpecial.get(id)) {
          const prev = lastSpecial.get(id)
          assert.notEqual(f.variant, prev, `${id} 不应连续重复上次穿插变体 ${f.variant}`)
          lastSpecial.set(id, f.variant)
          inSpecial.set(id, true)
        }
      }
    }
  }

  for (const { id } of groups) {
    const ratio = (mainTime.get(id) ?? 0) / (totalSteps * step)
    assert.ok(
      ratio >= 0.5 && ratio <= 0.7,
      `${id} 主力动作占比应处于 50%–70%，实际 ${(ratio * 100).toFixed(1)}%`
    )
  }
})

test('黑猫互动与出入座动画期间暂停自定义变体让位并在结束后恢复，Bot 双屏跳过 sip 且 reset 干净重置', () => {
  // 1. 黑猫互动让位（tease / rub / type / front）与恢复
  const sprites = [
    makeSprite('cat-target-0', { state: 'idle', action: 'thinking' }),
    makeSprite('cat-target-1', { state: 'completed', action: 'thinking' }),
    makeSprite('cat-target-2', { state: 'working', action: 'coding' })
  ]
  const { scene, room, layout } = createRoomScene(sprites, 7, 320)

  let now = 0
  let yieldedAtCat = false
  let resumedAfterCat = false
  let yieldedTarget: string | undefined

  for (let i = 0; i < 2000; i++) {
    now += 150
    scene.draw(now)
    const paused = sprites.find((s) => scene.workerFrame(s.id) === undefined)
    if (!yieldedAtCat && paused) {
      yieldedAtCat = true
      yieldedTarget = paused.id
    } else if (yieldedAtCat && yieldedTarget && scene.workerFrame(yieldedTarget)) {
      resumedAfterCat = true
      break
    }
  }
  assert.equal(yieldedAtCat, true, '黑猫互动/前景跳跃期间目标工位应暂停自定义变体')
  assert.equal(resumedAfterCat, true, '黑猫离开后目标工位应平滑恢复自定义变体')

  // painter.desk 在 wandSide !== 0 时也应抑制自定义变体（如 compare 不抽纸）
  const suppressed = captureDesk(spriteForVariant('compare'), 'compare', 4000, 8000, 1)
  assert.equal(
    suppressed.rects.some((r) => r.color === '#ffffff' && r.w === 9 && r.y < -6),
    false,
    'wandSide 逗猫棒互动期间不应绘制自定义抽纸动作'
  )

  // 2. 入座/撤场 motion 期间让位，结束后恢复
  const movingSpot = room.spots[0]
  movingSpot.motion = beamFrame(departure(0, 82, 164), 100)
  scene.layout(layout)
  now += 150
  scene.draw(now)
  assert.equal(scene.workerFrame(movingSpot.id), undefined, '入座/撤场期间应暂停自定义变体')

  movingSpot.motion = undefined
  scene.layout(layout)
  now += 150
  scene.draw(now)
  assert.ok(scene.workerFrame(movingSpot.id), 'motion 结束后应恢复自定义变体')

  // 3. Bot 双屏跳过 sip（场景调度与画笔双层保护）
  const botSprite = makeSprite('bot-0', { bot: true, family: 'claude', avatar: 'opus' })
  const botScene = createRoomScene([botSprite], 99, 320)
  const seenBotVariants = new Set<WorkerVariant>()
  for (let i = 0; i < 1500; i++) {
    botScene.scene.draw(i * 200)
    const f = botScene.scene.workerFrame('bot-0')
    if (f) seenBotVariants.add(f.variant)
  }
  assert.equal(seenBotVariants.has('sip'), false, 'Bot 双屏工位不应调度 sip 端咖啡变体')
  assert.equal(seenBotVariants.has('type'), true)
  assert.equal(seenBotVariants.has('eureka') || seenBotVariants.has('headphones'), true)

  const botSipGuarded = captureDesk(botSprite, 'sip', 4000, 8000)
  assert.equal(botSipGuarded.colorAt(16, 0), '#73dcff', 'Bot 双屏右屏应保持常驻')
  assert.equal(
    botSipGuarded.rects.some((r) => r.color === '#efe4d0'),
    false,
    'Bot 传入 sip 时不应绘制咖啡杯'
  )

  // 4. scene.reset() 干净重置状态
  scene.reset()
  for (const s of sprites) {
    assert.equal(scene.workerFrame(s.id), undefined, 'reset 后应清空工位动画帧')
  }
  scene.layout(layout)
  scene.draw(now + 200)
  assert.ok(scene.workerFrame(sprites[0].id), 'reset 后重新布局应可正常继续')
})

test('Bot 待机专属分组可轮换 phone/sneak 且按 ID 错峰不连重，普通 Worker 永不触发', () => {
  const botIdle = makeSprite('bot-idle-0', { bot: true, family: 'claude', avatar: 'opus', state: 'idle', action: 'thinking' })
  const botDone = makeSprite('bot-done-1', { bot: true, family: 'codex', avatar: 'astra', state: 'completed', action: 'thinking' })
  const humanIdle = makeSprite('human-idle-2', { bot: false, family: 'codex', avatar: 'sol', state: 'idle', action: 'thinking' })
  const humanDone = makeSprite('human-done-3', { bot: false, family: 'gemini', avatar: 'neon', state: 'completed', action: 'thinking' })
  const sprites = [botIdle, botDone, humanIdle, humanDone]
  const { scene } = createRoomScene(sprites, 303, 520)

  const seenById = new Map<string, Set<WorkerVariant>>(sprites.map((s) => [s.id, new Set()]))
  const lastSpecial = new Map<string, WorkerVariant | undefined>()
  const inSpecial = new Map<string, boolean>()

  for (let i = 0; i < 3000; i++) {
    scene.draw(i * 200)
    for (const s of sprites) {
      const f = scene.workerFrame(s.id)
      if (!f) continue
      seenById.get(s.id)!.add(f.variant)
      if (f.variant === 'swivel') {
        inSpecial.set(s.id, false)
      } else if (!inSpecial.get(s.id)) {
        assert.notEqual(f.variant, lastSpecial.get(s.id), `${s.id} 不应连续重复穿插变体 ${f.variant}`)
        lastSpecial.set(s.id, f.variant)
        inSpecial.set(s.id, true)
      }
    }
  }

  for (const b of [botIdle, botDone]) {
    const seen = seenById.get(b.id)!
    assert.equal(seen.has('phone'), true, `${b.id} 应调度到 phone 变体`)
    assert.equal(seen.has('sneak'), true, `${b.id} 应调度到 sneak 变体`)
    assert.equal(seen.has('swivel'), true, `${b.id} 应保留 swivel 常态`)
  }
  for (const h of [humanIdle, humanDone]) {
    const seen = seenById.get(h.id)!
    assert.equal(seen.has('phone'), false, `${h.id} 普通工位永不触发 phone`)
    assert.equal(seen.has('sneak'), false, `${h.id} 普通工位永不触发 sneak`)
    assert.equal(seen.has('swivel'), true)
  }

  // 同状态同初始时间的两个 Bot 工位按 ID 错峰，且单帧增量钳制 <= 250ms
  const botPair = [
    makeSprite('bot-stagger-a', { bot: true, family: 'claude', avatar: 'opus', state: 'idle', action: 'thinking' }),
    makeSprite('bot-stagger-b', { bot: true, family: 'claude', avatar: 'opus', state: 'idle', action: 'thinking' })
  ]
  const pairScene = createRoomScene(botPair, 505, 320).scene
  pairScene.draw(1000)
  const fA = pairScene.workerFrame('bot-stagger-a')!
  const fB = pairScene.workerFrame('bot-stagger-b')!
  assert.notEqual(`${fA.variant}:${Math.round(fA.elapsed)}`, `${fB.variant}:${Math.round(fB.elapsed)}`)

  const target = fA.elapsed + 250 < fA.duration ? fA : fB
  const targetId = target === fA ? 'bot-stagger-a' : 'bot-stagger-b'
  pairScene.draw(20_000)
  const jumped = pairScene.workerFrame(targetId)!
  assert.equal(jumped.variant, target.variant)
  assert.equal(jumped.elapsed - target.elapsed, 250)

  // painter.desk 双层隔离：普通工位或工作态 Bot 即使传入 phone/sneak 也不绘制手机背壳
  for (const badSprite of [
    humanIdle,
    makeSprite('bot-working', { bot: true, family: 'claude', avatar: 'opus', state: 'working', action: 'coding' })
  ]) {
    for (const v of ['phone', 'sneak'] as const) {
      const guarded = captureDesk(badSprite, v, 1200, 7000)
      assert.equal(
        guarded.rects.some((r) => r.color === '#94a3b8' && r.w === 3 && r.h === 5),
        false,
        `${badSprite.id} 不应绘制 ${v} 手机背壳`
      )
    }
  }
})

test('phone 与 sneak 像素几何、阶段切换及多 Bot 造型在 280/320/520px 包络内', () => {
  const botLooks: Sprite[] = [
    makeSprite('bot-look-0', { bot: true, family: 'claude', avatar: 'opus', state: 'idle', action: 'thinking' }),
    makeSprite('bot-look-1', { bot: true, family: 'codex', avatar: 'astra', state: 'completed', action: 'thinking' }),
    makeSprite('bot-look-2', { bot: true, family: 'gemini', avatar: 'neon', state: 'idle', action: 'thinking' }),
    makeSprite('bot-look-3', { bot: true, family: 'claude', avatar: 'sonnet', state: 'completed', action: 'thinking' })
  ]

  // 1. 三档宽度包络 + 双屏常驻（覆盖多款 Bot 造型与两款变体关键阶段）
  for (const sprite of botLooks) {
    for (const [variant, elapsed] of [
      ['phone', 1200],
      ['phone', 3000],
      ['sneak', 1200],
      ['sneak', 2850],
      ['sneak', 3400],
      ['sneak', 4050],
      ['sneak', 4600]
    ] as const) {
      const { rects, colorAt } = captureDesk(sprite, variant, elapsed, 7000)
      assert.equal(colorAt(-22, 0), '#242b3b', `${sprite.id} ${variant}@${elapsed} 左屏外框缺失`)
      assert.equal(colorAt(-19, 0), '#323a56', `${sprite.id} ${variant}@${elapsed} 左屏背板缺失`)
      assert.equal(colorAt(21, 0), '#242b3b', `${sprite.id} ${variant}@${elapsed} 右屏外框缺失`)
      assert.equal(colorAt(13, 0), '#323a56', `${sprite.id} ${variant}@${elapsed} 右屏背板缺失`)
      for (const viewport of [280, 320, 520]) {
        const width = viewport / 2 - 6
        const columns = viewport < 520 ? 2 : 4
        for (let col = 0; col < columns; col++) {
          const cell = deskCell(width, columns, col, true)
          const deskY = 39
          for (const r of rects) {
            assert.equal(
              (cell.x + r.x) * pixelScale >= cell.left &&
                (cell.x + r.x + r.w) * pixelScale <= cell.left + cell.span,
              true,
              `${sprite.id} ${variant}@${elapsed} 在 ${viewport}px 第 ${col + 1} 列水平越界: x=${r.x}, w=${r.w}`
            )
            assert.equal(
              deskY + r.y >= 0 && deskY + r.y + r.h <= deskStride + 10,
              true,
              `${sprite.id} ${variant}@${elapsed} 在 ${viewport}px 垂直越界`
            )
          }
        }
      }
    }
  }

  // 2. phone 变体：背面朝外、2px 细手划屏、面部打光与 [2600, 3800) 笑眼飘心
  const bot = botLooks[0]
  const phoneScrollA = captureDesk(bot, 'phone', 0, 7000)
  const phoneScrollB = captureDesk(bot, 'phone', 250, 7000)
  // 银灰背壳 + 左上角深色镜头模组 + 镜头反光 + 顶沿内侧屏光，非亮屏朝外
  assert.equal(phoneScrollA.colorAt(0, 0), '#94a3b8', 'phone 中央应为银灰背壳')
  assert.equal(phoneScrollA.colorAt(-1, -1), '#334155', 'phone 左上角应为深色镜头模组')
  assert.equal(phoneScrollA.colorAt(-1, -2), '#a6edff', 'phone 镜头应有高光')
  assert.ok(
    phoneScrollA.rects.some((r) => r.x === -2 && r.y === -4 && r.w === 5 && r.h === 1 && r.color.startsWith('rgba(186,230,253,')),
    'phone 顶沿应有内侧屏幕透光'
  )
  assert.ok(
    phoneScrollA.rects.some((r) => r.x === -5 && r.y === -6 && r.w === 10 && r.h === 5 && r.color.startsWith('rgba(125,211,252,')),
    'phone 面部应有屏幕打光'
  )
  // 2px 细手与右手划屏切换
  const leftHandA = phoneScrollA.rects.find((r) => r.x === -4 && r.y === 0 && r.w === 2 && r.h === 2 && r.color === '#fde6c4')
  const rightHandA = phoneScrollA.rects.find((r) => r.x === 3 && r.y === 0 && r.w === 2 && r.h === 2 && r.color === '#fde6c4')
  const rightHandB = phoneScrollB.rects.find((r) => r.x === 3 && r.y === -1 && r.w === 2 && r.h === 2 && r.color === '#fde6c4')
  assert.ok(leftHandA && rightHandA && rightHandB, 'phone 应绘制 2px 细手且右手随时间上下划屏')
  assert.equal(
    phoneScrollA.rects.some((r) => r.color.startsWith('rgba(244,114,182,')),
    false,
    'phone 非笑眼时段不应飘心'
  )

  // [2600, 3800) 笑眼与飘心
  const phoneHappy = captureDesk(bot, 'phone', 3000, 7000)
  assert.ok(
    phoneHappy.rects.some((r) => r.color === '#f472b6' && r.w === 1 && r.h === 1 && r.y === -4),
    'phone@3000 应出现笑眼腮红'
  )
  assert.ok(
    phoneHappy.rects.some((r) => r.x >= 11 && r.y <= -12 && r.color.startsWith('rgba(244,114,182,')),
    'phone@3000 应出现飘起爱心'
  )

  // 3. sneak 变体四阶段：[0,2700) 刷屏 -> [2700,3150) 惊跳藏机 -> [3150,3750) 左瞟 -> [3750,4400) 右瞟 -> >=4400 恢复
  const sneakHold = captureDesk(bot, 'sneak', 1200, 7000)
  assert.equal(sneakHold.colorAt(0, 0), '#94a3b8', 'sneak@1200 应持机背壳朝外刷屏')

  const sneakStartled = captureDesk(bot, 'sneak', 2850, 7000)
  assert.equal(
    sneakStartled.rects.some((r) => r.color === '#94a3b8' && r.w === 3 && r.h === 5),
    false,
    'sneak@2850 惊跳藏机时手机应消失'
  )
  assert.ok(
    sneakStartled.rects.some((r) => r.x === 12 && r.color === '#facc15'),
    'sneak@2850 应绘制 ! 惊跳提示'
  )
  assert.equal(sneakStartled.colorAt(-5, 3), '#fde6c4', 'sneak@2850 左手应回到键盘')
  assert.equal(sneakStartled.colorAt(3, 3), '#fde6c4', 'sneak@2850 右手应回到键盘')

  const sneakLeft = captureDesk(bot, 'sneak', 3400, 7000)
  const sneakRight = captureDesk(bot, 'sneak', 4050, 7000)
  assert.equal(sneakLeft.rects.some((r) => r.x === 12 && r.color === '#facc15'), false, 'sneak@3400 偷瞟时 ! 应消失')
  const eyeXs = (rects: Rect[]) =>
    rects
      .filter((r) => r.w === 2 && r.h === 2 && r.y === -7 && r.x >= -5 && r.x <= 4)
      .map((r) => r.x)
      .sort((a, b) => a - b)
  assert.deepEqual(eyeXs(sneakLeft.rects), [-5, 1], 'sneak@3400 应向左偷瞟')
  assert.deepEqual(eyeXs(sneakRight.rects), [-3, 3], 'sneak@4050 应向右偷瞟')

  const sneakResume = captureDesk(bot, 'sneak', 4600, 7000)
  assert.equal(sneakResume.colorAt(0, 0), '#94a3b8', 'sneak@4600 应恢复刷手机')
})

test('Bot 摸鱼动画在黑猫互动、出入座与 reset 时立刻礼让与清理', () => {
  const bot = makeSprite('bot-yield-0', { bot: true, family: 'claude', avatar: 'opus', state: 'idle', action: 'thinking' })
  const { scene, room, layout } = createRoomScene([bot], 11, 320)

  let now = 0
  let yieldedAtCat = false
  let resumedAfterCat = false
  for (let i = 0; i < 2000; i++) {
    now += 150
    scene.draw(now)
    const frame = scene.workerFrame(bot.id)
    if (!yieldedAtCat && frame === undefined) yieldedAtCat = true
    else if (yieldedAtCat && frame !== undefined) {
      resumedAfterCat = true
      break
    }
  }
  assert.equal(yieldedAtCat, true, '黑猫互动/前景跳跃期间 Bot 应暂停摸鱼动画')
  assert.equal(resumedAfterCat, true, '黑猫离开后 Bot 应恢复动画')

  // wandSide !== 0 时 painter.desk 抑制 phone/sneak
  for (const v of ['phone', 'sneak'] as const) {
    const suppressed = captureDesk(bot, v, 1200, 7000, 1)
    assert.equal(
      suppressed.rects.some((r) => r.color === '#94a3b8' && r.w === 3 && r.h === 5),
      false,
      `wandSide 互动期间不应绘制 ${v} 手机`
    )
  }

  // 入座光束 / 撤场推车 motion 期间暂停
  room.spots[0].motion = beamFrame(departure(0, 82, 164), 100)
  scene.layout(layout)
  now += 150
  scene.draw(now)
  assert.equal(scene.workerFrame(bot.id), undefined, '入座/撤场期间 Bot 应暂停动画')

  // reset() 彻底清理
  room.spots[0].motion = undefined
  scene.layout(layout)
  now += 150
  scene.draw(now)
  assert.ok(scene.workerFrame(bot.id))
  scene.reset()
  assert.equal(scene.workerFrame(bot.id), undefined, 'reset 后应清空 Bot 动画帧')
})
