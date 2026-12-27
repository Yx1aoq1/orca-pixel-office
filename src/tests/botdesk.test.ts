import { assert, test } from 'orca/testing'
import { studioSeats } from './fixtures'
import { toSprite } from '../panel/presentation'
import { assign, styles } from '../pixel/characters'
import { beamFrame, departure } from '../pixel/beam'
import { painter } from '../pixel/painter'
import { themes, workshop } from '../pixel/scenery'
import { wallHeight, hallHeight, hallFrame, hallStride, deskCell, pixelScale } from '../pixel/layout'

function deskPixels(sprite: ReturnType<typeof toSprite>, motion?: ReturnType<typeof beamFrame>) {
  const rects: { x: number; y: number; w: number; h: number; color: string; alpha: number }[] = []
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
  painter(ctx as unknown as CanvasRenderingContext2D).desk(0, 0, sprite, 0, undefined, motion)
  return {
    rects,
    colorAt(x: number, y: number) {
      return rects
        .filter((r) => r.alpha === 1 && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
        .pop()?.color
    },
    spillColors() {
      return rects
        .filter((r) => r.w === 17 && r.h === 3 && r.y === 4 && r.alpha > 0 && r.alpha < 1)
        .map((r) => r.color)
    }
  }
}

test('普通工位翻看文件时左侧电脑常驻，右侧保留六层纸堆，屏光随动作切换', () => {
  const seat = studioSeats(0).find((s) => s.id === 'review')!
  for (const [state, action, glow] of [
    ['working', 'coding', '#73dcff'],
    ['working', 'reading', '#ffdc8a'],
    ['working', 'running', '#77eac1'],
    ['completed', 'thinking', undefined],
    ['idle', 'thinking', undefined]
  ] as const) {
    const pixels = deskPixels(toSprite({ ...seat, state, action }, 0))
    assert.equal(pixels.colorAt(-19, 0), '#242b3b', action)
    assert.equal(pixels.colorAt(-16, 0), '#323a56', action)
    assert.equal(pixels.colorAt(-13, 0), glow ?? '#515d75', action)
    assert.deepEqual(pixels.spillColors(), glow ? [glow] : [], action)
    if (action === 'reading') {
      for (let y = -6; y <= 4; y += 2) {
        assert.equal(pixels.colorAt(12, y), '#fff8dc')
        assert.equal(pixels.colorAt(12, y + 1), '#b8b79f')
      }
    }
  }
})

test('撤场推车按原尺寸搬运熄屏空桌，Bot 工位的背板与屏光留在格内', () => {
  const seats = studioSeats(0)
  const worker = toSprite(seats.find((s) => s.id === 'main')!, 0)
  const fx = departure(0, 82, 164)
  const ground = deskPixels(worker, beamFrame(fx, 1050))
  const frame = beamFrame(fx, 1150 + fx.approachMs + 260)
  assert.equal(frame.carrying && frame.load === 1, true)
  const carried = deskPixels(worker, frame)
  assert.deepEqual(carried.rects, ground.rects.map((r) => ({ ...r, y: r.y + 3 + frame.bump })))
  assert.equal(ground.colorAt(-19, 0), '#242b3b')
  assert.equal(ground.colorAt(-16, 0), '#323a56')
  assert.equal(ground.colorAt(-13, 0), '#515d75')
  assert.deepEqual(ground.spillColors(), [])

  const bot = seats.find((s) => s.id === 'bot0')!
  for (const [state, action, glow, rightScreen] of [
    ['idle', 'thinking', undefined, true],
    ['working', 'reading', '#ffdc8a', false],
    ['working', 'thinking', '#73dcff', true]
  ] as const) {
    const pixels = deskPixels(toSprite({ ...bot, state, action }, 0))
    assert.equal(pixels.colorAt(-22, 0), '#242b3b', action)
    assert.equal(pixels.colorAt(-19, 0), '#323a56', action)
    assert.equal(pixels.colorAt(-16, 0), glow ?? '#515d75', action)
    if (rightScreen) {
      assert.equal(pixels.colorAt(21, 0), '#242b3b', action)
      assert.equal(pixels.colorAt(18, 0), '#323a56', action)
      assert.equal(pixels.colorAt(16, 0), glow ?? '#515d75', action)
    } else {
      assert.equal(pixels.colorAt(12, 0), '#fff8dc')
      assert.equal(pixels.colorAt(21, 0), undefined)
    }
    assert.deepEqual(pixels.spillColors(), glow ? (rightScreen ? [glow, glow] : [glow]) : [], action)
    for (const [viewport, columns] of [
      [320, 2],
      [520, 4]
    ]) {
      for (let i = 0; i < columns; i++) {
        const cell = deskCell((viewport - 12) / pixelScale, columns, i, true)
        assert.equal(
          pixels.rects.every(({ x, y, w, h }) =>
            (cell.x + x) * pixelScale >= cell.left &&
            (cell.x + x + w) * pixelScale <= cell.left + cell.span &&
            y + 27 >= 0 && y + h + 27 <= hallStride
          ),
          true,
          `${action} / ${viewport}px / 第 ${i + 1} 列`
        )
      }
    }
  }
})

test('两列和四列 Bot 的末排高亮框下保留 16 CSS px 网格', () => {
  for (const columns of [2, 4]) {
    const rows = Math.ceil(4 / columns)
    const frameBottom = rows * (hallFrame.top + hallFrame.height)
    assert.equal(hallHeight(rows) * 2 - frameBottom, 16)
  }
})

test('空闲双屏在所有蒸汽帧保持完整，杯托不越过窄栏或四列工位', () => {
  const bot = toSprite(studioSeats(0).find((s) => s.role === 'Bot' && s.state === 'idle')!)
  const rects: number[][] = []
  const ctx = {
    save() {},
    restore() {},
    translate() {},
    fillRect(...rect: number[]) {
      rects.push(rect)
    }
  } as unknown as CanvasRenderingContext2D
  const art = painter(ctx)
  for (let t = 0; t < 32; t++) {
    rects.length = 0
    art.desk(0, 0, bot, t)
    for (const x of [-21, 10]) {
      const screen = rects.findIndex(([a, b, w, h]) => a === x && b === -5 && w === 11 && h === 10)
      assert.equal(screen >= 0, true)
      // 跳过背板亮边与指示灯，后续绘制不得覆盖屏幕。
      for (const [a, b, w, h] of rects.slice(screen + 3))
        assert.equal(a + w <= x || a >= x + 11 || b + h <= -5 || b >= 5, true)
    }
    const cup = rects.filter(([x, y]) => x >= 22 && y <= 12)
    assert.equal(
      cup.some(([x, y, w, h]) => x === 23 && y === 1 && w === 4 && h === 4),
      true
    )
    assert.equal(cup.filter(([x, y]) => x >= 23 && y < 0).length === 5, true)
    for (const [panel, cols] of [
      [280, 2],
      [520, 4]
    ]) {
      const half = (panel - 12) / cols / 2 - 3
      assert.equal(
        cup.every(([x, , w]) => x >= 22 && (x + w) * 2 <= half),
        true
      )
    }
  }
})

test('总部与四套项目墙等高，双窗与圆钟按整数像素绘制且不越界', () => {
  assert.equal(pixelScale, 2)
  assert.equal(wallHeight * pixelScale, 56)
  for (const viewport of [280, 320, 340, 420, 520]) {
    const width = Math.floor((viewport - 12) / pixelScale)
    const windows: number[] = []
    const clock: number[] = []
    let bottom = 0
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        bottom = Math.max(bottom, y + h)
        assert.equal([x, y, w, h].every(Number.isInteger), true)
        assert.equal(x >= 0 && y >= 0 && x + w <= width && y + h <= wallHeight, true)
        if (this.fillStyle === '#181e39' && h > 6) windows.push(h)
        if (this.fillStyle === '#929ab9') clock.push(w)
      }
    }
    const art = painter(ctx as unknown as CanvasRenderingContext2D)
    for (const [hour, minute] of [
      [0, 0],
      [3, 15],
      [6, 30],
      [9, 45],
      [10, 8]
    ]) {
      windows.length = clock.length = 0
      art.wall(width, minute, new Date(2026, 0, 1, hour, minute))
      assert.deepEqual(windows, [20, 20])
      assert.equal(clock.length, 11)
      assert.equal(clock.length * pixelScale, 22)
      assert.equal(Math.max(...clock), clock.length)
    }
    const hallBottom = bottom
    assert.equal(hallBottom, wallHeight)
    for (const theme of themes) {
      bottom = 0
      workshop(art, width, theme, 0)
      assert.equal(bottom, hallBottom)
    }
  }
})

test('同屏优先款稳定错开，所有形象在五种状态均可绘制', () => {
  const ctx = {
    fillRect() {},
    save() {},
    restore() {},
    translate() {}
  } as unknown as CanvasRenderingContext2D
  const art = painter(ctx)
  for (const [family, model] of [
    ['codex', 'gpt-6.3-astra'],
    ['claude', 'claude-opus-5-5'],
    ['gemini', 'gemini-4-carbon'],
    ['bot', 'antigravity']
  ] as const) {
    const seats = styles[family].map((_, i) => ({
      ...studioSeats(0)[family === 'bot' ? 0 : 1],
      id: String(i),
      model
    }))
    const sprites = seats.map((s) => toSprite(s))
    const looks = assign(sprites)
    assert.deepEqual(looks, assign(sprites))
    assert.deepEqual(looks.map((l) => l.style).sort(), [...styles[family]].sort())
    if (family !== 'bot') assert.equal(looks[0].style, styles[family][family === 'gemini' ? 1 : 0])
    for (const state of ['working', 'completed', 'failed', 'waiting', 'idle'] as const)
      looks.forEach((look, i) => art.desk(30, 30, toSprite({ ...seats[i], needs: [], state }), i + 1, look))
  }
})

test('waiting 状态在 urgent 为 true 时绘制双感叹号', () => {
  const waiting = {
    ...studioSeats(0).find((s) => s.role !== 'Bot')!,
    state: 'waiting' as const,
    stateSince: 1000,
    needs: []
  }
  const drawn: Array<{ fillStyle: string; x: number; y: number; w: number; h: number }> = []
  const ctx = {
    fillStyle: '',
    save() {},
    restore() {},
    translate() {},
    fillRect(x: number, y: number, w: number, h: number) {
      drawn.push({ fillStyle: this.fillStyle, x, y, w, h })
    }
  }
  const art = painter(ctx as unknown as CanvasRenderingContext2D)
  const marks = (now: number) => {
    drawn.length = 0
    art.desk(0, 0, toSprite(waiting, now), 0)
    return drawn
      .filter(
        (r) =>
          r.fillStyle === '#101326' &&
          r.x >= 12 &&
          r.x + r.w <= 19 &&
          r.y >= -24 &&
          r.y + r.h <= -16
      )
      .map(({ x, y, w, h }) => [x, y, w, h])
  }
  assert.deepEqual(marks(61000), [
    [14, -23, 2, 4],
    [14, -18, 2, 1]
  ])
  assert.deepEqual(marks(61001), [
    [12, -23, 2, 4],
    [12, -18, 2, 1],
    [16, -23, 2, 4],
    [16, -18, 2, 1]
  ])
})
