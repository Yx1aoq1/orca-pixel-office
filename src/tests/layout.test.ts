import { assert, test } from 'orca/testing'
import { studioSeats } from './fixtures'
import { caption, speech } from '../panel/presentation'
import { studioRooms } from '../panel/rooms'
import { tracks } from '../pixel/scenery'
import { deskCell, projectColumns, deskStride, floorSize } from '../pixel/layout'

test('项目室以侧栏视口为断点，280 两列，320 起三列，520 起四列', () => {
  assert.deepEqual(
    [280, 319, 320, 340, 360, 420, 519, 520].map(projectColumns),
    [2, 2, 3, 3, 3, 3, 3, 4]
  )
  assert.equal(floorSize(Math.ceil(3 / projectColumns(340)), 208).lounge !== undefined, true)
  assert.deepEqual(floorSize(Math.ceil(3 / projectColumns(280)), 208, 134), { height: 203, lounge: 154 })
})

test('三列工位为完整气泡、角色型号和胶囊预留宽度，左右留有间隙', () => {
  const seats = studioRooms(studioSeats(0)).current.members
  for (const viewport of [320, 340, 360]) {
    const width = (viewport - 12) / 2
    const cols = projectColumns(viewport)
    let end = 0
    seats.forEach((seat, i) => {
      const { left, span, x, compact } = deskCell(width, cols, i, false)
      assert.equal(left >= end && left + span <= width * 2, true)
      assert.equal(left <= x * 2 - 40 && left + span >= x * 2 + 40, true)
      const { label, pill } = caption(seat, compact)
      const textWidth = (text: string) =>
        Array.from(text).reduce((sum, c) => sum + (c.charCodeAt(0) > 127 ? 10 : 6.1), 0)
      assert.equal(
        Math.max(textWidth(label), textWidth(pill) + 8, textWidth(speech(seat)) + 4) <= span,
        true
      )
      end = left + span + 6
    })
  }
})

test('三列多排竖线走工位间隙，不穿过中间成员及其名牌', () => {
  const width = 154
  const row = [0, 1, 2].map((i) => deskCell(width, 3, i, false))
  for (const linked of [true, false]) {
    const spots = row.map((c) => ({ x: c.x, y: 39, linked }))
    spots.push({ x: 77, y: 39 + deskStride, linked: true })
    const trunk = tracks(width, spots).find(([, y, , b]) => y < 39 && b > 39)!
    assert.equal(trunk[0], trunk[2])
    assert.equal(trunk[0] * 2 - 2 >= row[0].left + row[0].span, true)
    assert.equal(trunk[0] * 2 + 2 <= row[1].left, true)
  }
})
