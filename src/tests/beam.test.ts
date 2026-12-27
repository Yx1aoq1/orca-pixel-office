import { assert, test } from 'orca/testing'
import { studioSeats } from './fixtures'
import { toSprite } from '../panel/presentation'
import { painter } from '../pixel/painter'
import { shine, beamFrame, departure } from '../pixel/beam'
import { deskCell, projectColumns } from '../pixel/layout'

const a = toSprite(studioSeats(1000000)[1])

test('三种宽度下光束与星粒全程在工位内，升降与透明度方向正确', () => {
  for (const kind of ['depart', 'arrive'] as const) {
    const fx = kind === 'depart' ? departure(0, 82, 164) : { kind, start: 0 }
    const end = fx.kind === 'depart' ? fx.duration : 700
    assert.equal(beamFrame(fx, 0).opacity, kind === 'depart' ? 1 : 0)
    assert.equal(beamFrame(fx, end).opacity, kind === 'depart' ? 0 : 1)
    for (const viewport of [280, 340, 420]) {
      const width = (viewport - 12) / 2,
        cols = projectColumns(viewport)
      for (let i = 0; i < cols; i++) {
        const cell = deskCell(width, cols, i, false)
        let count = 0
        for (let t = 0; t <= end; t += 10)
          shine(
            {
              box(x, y, w, h) {
                count++
                assert.equal([x, y, w, h].every(Number.isInteger), true)
                assert.equal(
                  x * 2 >= cell.left && (x + w) * 2 <= cell.left + cell.span && y >= 0 && y + h <= 68,
                  true
                )
              }
            },
            cell.x,
            39,
            beamFrame(fx, t)
          )
        assert.equal(count > 100, true)
      }
    }
  }
})

test('跨列进场和退场按实际距离匀速行驶，整车与气泡越过边界才清场', () => {
  for (const viewport of [280, 320, 340, 420, 520]) {
    const w = (viewport - 12) / 2,
      cols = projectColumns(viewport)
    for (let i = 0; i < cols; i++) {
      const cell = deskCell(w, cols, i, false),
        fx = departure(0, cell.x, w)
      const at = (time: number) => beamFrame(fx, time)
      const pickup = 1150 + fx.approachMs,
        roll = pickup + 260
      assert.equal(fx.approachMs >= 350 && fx.approachMs <= 600, true)
      assert.equal(fx.exitMs >= 650 && fx.exitMs <= 1150, true)
      assert.equal(at(1150).cartX + 23 < 0, true)
      assert.equal(at(pickup).cartX, cell.x)
      assert.equal(at(roll).load, 1)
      assert.equal(at(roll).carrying, true)
      assert.equal(at(fx.duration - 1).cartX - 34 > w, true)
      assert.equal(at(fx.duration - 1).bubbleX - 14 > w, true)
      assert.equal(at(fx.duration).crew, false)
      let previous = fx.from
      for (let time = 1150; time < fx.duration; time += 10) {
        const frame = at(time)
        assert.equal(frame.crew, true)
        assert.equal(frame.cartX >= previous && frame.cartX - previous <= 5, true)
        assert.equal(frame.bubbleX, frame.cartX - 29)
        assert.equal(frame.deskOpacity, 1)
        assert.equal(frame.carrying, time >= pickup)
        previous = frame.cartX
      }
    }
  }
})

test('第一幕保持空桌与暗屏，第二幕推车绘制跨过左右格线，无单格裁剪', () => {
  const fx = departure(0, 82, 164)
  const at = (ms: number) => beamFrame(fx, ms)
  assert.equal(at(400).opacity, 1)
  assert.equal(at(700).opacity < 1 && at(700).rise > 0, true)
  assert.equal(at(1050).opacity, 0)
  assert.equal(at(1149).crew, false)
  const stack: number[][] = []
  let x = 0,
    y = 0
  const rects: { x: number; y: number; w: number; h: number; color: string }[] = []
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    save() {
      stack.push([x, y, this.globalAlpha])
    },
    restore() {
      ;[x, y, this.globalAlpha] = stack.pop()!
    },
    translate(a: number, b: number) {
      x += a
      y += b
    },
    fillRect(a: number, b: number, w: number, h: number) {
      rects.push({ x: x + a, y: y + b, w, h, color: this.fillStyle })
    }
  }
  const art = painter(ctx as unknown as CanvasRenderingContext2D)
  for (const time of [0, 700, 1050, 1149, 1350, 1600]) {
    rects.length = 0
    art.desk(82, 39, a, 0, undefined, at(time))
    assert.equal(
      rects.some((r) => r.x === 62 && r.y === 44 && r.w === 40 && r.h === 6),
      true
    )
    assert.equal(
      rects.some((r) => r.color === '#242b3b'),
      true
    )
    if (time >= 1050)
      assert.equal(
        rects.some((r) => r.color === '#e58862'),
        false
      )
  }
  // 比较完整绘制序列，除去整桌平移后，每一块像素的位置、大小与颜色都必须一致。
  function relativeDesk() {
    const origin = rects[0]
    return rects.map((r) => ({ ...r, x: r.x - origin.x, y: r.y - origin.y }))
  }
  const empty = relativeDesk()
  const pickup = 1150 + fx.approachMs
  const heights = new Set<number>()
  for (let ms = pickup; ms < fx.duration; ms += 10) {
    rects.length = 0
    const frame = at(ms)
    art.desk(frame.cartX, 39, a, 0, undefined, frame)
    assert.deepEqual(relativeDesk(), empty)
    const bottom = Math.max(...rects.map((r) => r.y + r.h))
    rects.length = 0
    art.cart(frame, 39, 0)
    const rail = rects.find((r) => r.color === '#eef6ff')!
    assert.equal(rail.w >= 40, true)
    assert.equal(rail.x + rail.w / 2, frame.cartX)
    if (frame.load === 1) {
      assert.equal(bottom, rail.y)
      heights.add(rail.y)
    } else assert.equal(bottom <= rail.y, true)
  }
  assert.deepEqual([...heights].sort(), [57, 58])
  for (const ms of [
    pickup - fx.approachMs / 2,
    pickup + 130,
    pickup + 260 + fx.exitMs * 0.44,
    fx.duration - 1
  ]) {
    rects.length = 0
    const f = at(ms)
    if (f.carrying) art.desk(f.cartX, 39, a, 0, undefined, f)
    art.cart(f, 39, 0)
    assert.equal(stack.length, 0)
    assert.equal(
      rects.every((r) => r.y >= 0 && r.y + r.h <= 68),
      true
    )
    if (ms < pickup)
      assert.equal(
        rects.some((r) => r.x < 54 && r.color === '#ffda2d'),
        true
      )
    if (f.load > 0 && f.load < 1)
      assert.equal(rects.filter((r) => r.color === '#c0cce2' && r.w === 2).length, 3)
    if (f.exit > 0)
      assert.equal(
        rects.some((r) => r.x > 109 && r.color === '#eef6ff'),
        true
      )
    if (ms === fx.duration - 1)
      assert.equal(
        rects.every((r) => r.x > 164),
        true
      )
  }
})
