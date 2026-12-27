import { assert, test } from 'orca/testing'
import { studioSeats } from './fixtures'
import { studioRooms } from '../panel/rooms'
import { painter } from '../pixel/painter'
import { assignThemes, themes, thumbnail, workshop, station, tracks, lounge } from '../pixel/scenery'
import { wallHeight, floorSize } from '../pixel/layout'

test('同哈希项目错开，排序变化不影响主题，所有主题支持两种画幅', () => {
  const names = ['lantern-lab', 'orbit-notes', 'a', 'b']
  // 两个项目单独分配时命中同一主题，同屏才会错开。
  assert.equal(assignThemes([names[0]]).get(names[0]), assignThemes([names[1]]).get(names[1]))
  const selected = assignThemes(names)
  assert.equal(new Set(selected.values()).size, 4)
  assert.deepEqual([...selected], [...assignThemes([...names].reverse())])
  for (const theme of themes) {
    for (const [width, height] of [
      [25, 20],
      [134, wallHeight],
      [164, wallHeight],
      [204, wallHeight],
      [254, wallHeight]
    ]) {
      const ctx = {
        fillRect(x: number, y: number, w: number, h: number) {
          assert.equal(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height, true)
        }
      } as unknown as CanvasRenderingContext2D
      if (width === 25) thumbnail(painter(ctx), theme, 1)
      else workshop(painter(ctx), width, theme, 1)
    }
  }
})

test('中继口下方单人直连，多排中线对称且不穿墙、不连接独立终端', () => {
  for (const w of [134, 164, 204, 254]) {
    const mid = Math.floor(w / 2)
    const one = { x: mid, y: 39, linked: true }
    assert.deepEqual(tracks(w, [one]), [[mid, 0, mid, 10]])
    assert.deepEqual(tracks(w, [{ ...one, linked: false }]), [])
    const left = Math.floor(w / 4),
      right = w - left
    const lines = tracks(w, [
      { ...one, x: left },
      { ...one, x: right },
      { ...one, y: 107 }
    ])
    assert.deepEqual(lines, [
      [mid, 0, mid, 4],
      [left, 4, right, 4],
      [left, 4, left, 10],
      [right, 4, right, 10],
      [mid, 4, mid, 78]
    ])
    for (const [x, y, a, b] of lines)
      assert.equal(x >= 0 && a < w && y >= 0 && b < 107 && (x === a || y === b), true)
  }
})

test('地板覆盖可视底部，有工位且宽度足够时保留常驻休息区', () => {
  const single = floorSize(1, 281)
  assert.equal(single.height, 141)
  assert.equal(single.lounge! >= 86 && single.lounge! + 49 <= single.height, true)
  assert.deepEqual(floorSize(2, 281, 118), { height: 203, lounge: 154 })
  const tall = floorSize(2, 400)
  assert.equal(tall.lounge! >= 154 && tall.lounge! + 49 <= tall.height, true)
  assert.deepEqual(floorSize(3, 200, 154), { height: 271, lounge: 222 })
  assert.deepEqual(floorSize(2, 0, 117), { height: 137, lounge: undefined })
  assert.deepEqual(floorSize(0, 200, 154), { height: 100, lounge: undefined })
})

test('站点只在有待处理或失败成员时亮粉色，切换状态不改变项目配色', () => {
  const member = studioSeats(0)[1]
  for (const theme of themes) {
    const normal = station(theme, 0)
    for (const state of ['working', 'completed', 'waiting', 'blocked', 'failed'] as const) {
      const room = studioRooms([{ ...member, state }]).current
      const mark = station(theme, room.needs)
      assert.equal(mark.alert, ['waiting', 'blocked', 'failed'].includes(state))
      assert.equal(mark.accent, normal.accent)
    }
  }
})

test('休息角在五种宽度、四套主题和 20 帧内均不越界', () => {
  for (const width of [134, 154, 164, 204, 254]) {
    const { height, lounge: y } = floorSize(1, 208)
    const art = painter({
      fillRect(x: number, top: number, w: number, h: number) {
        assert.equal(x >= 0 && top >= y! && w > 0 && h > 0 && x + w <= width && top + h <= height, true)
      }
    } as CanvasRenderingContext2D)
    for (const theme of themes) for (let t = 0; t < 20; t++) lounge(art, width, y!, theme, t)
  }
})
