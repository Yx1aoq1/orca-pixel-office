import { assert, test } from 'orca/testing'
import { keepScroll } from '../panel/scroll'

test('快照、气泡和成员变化后按最终高度恢复滚动位置', () => {
  const page = { scrollTop: 213, clientHeight: 810, scrollHeight: 1090 }
  for (const height of [1090, 1090, 1226, 1090, 1010, 1100]) {
    const before = page.scrollTop
    keepScroll([page], () => {
      page.scrollHeight = 38
      page.scrollTop = 0
      page.scrollHeight = height
    })
    assert.equal(page.scrollTop, Math.min(before, height - 810))
  }
  assert.equal(page.scrollTop, 200)
})

test('详情和铃铛开关的焦点滚动不影响页面，弹窗内容各自钳制', () => {
  const page = { scrollTop: 280, clientHeight: 810, scrollHeight: 1090 }
  const details = { scrollTop: 125, clientHeight: 480, scrollHeight: 900 }
  const bell = { scrollTop: 170, clientHeight: 320, scrollHeight: 620 }
  for (const dialog of [details, bell]) {
    keepScroll([page], () => {
      page.scrollTop = 0
    })
    assert.equal(page.scrollTop, 280)
    const before = dialog.scrollTop
    keepScroll([page, dialog], () => {
      page.scrollTop = 10
      dialog.scrollTop = 0
    })
    assert.equal(dialog.scrollTop, before)
    keepScroll([page, dialog], () => {
      dialog.scrollTop = 0
      dialog.scrollHeight = dialog.clientHeight + 90
    })
    assert.equal(dialog.scrollTop, 90)
    keepScroll([page], () => {
      page.scrollTop = 0
    })
    assert.equal(page.scrollTop, 280)
  }
})
