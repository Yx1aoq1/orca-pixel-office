import { assert, test } from 'orca/testing'
import type { Studio } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { panelHarness } from './panel-harness'

test('直接点击 Bot 与 Worker 工位跳转，铃铛保留事项 ID，失效时显示轻提示', async () => {
  const [lead, worker] = studioSeats(Date.now())
  const bot = { ...lead, items: [{ id: 'approval', chat: { id: 'item-chat', title: '待办' } }] }
  const terminalWorker = { ...worker, id: 'pty-worker', terminalId: 'term-1' }
  let canOpen = true
  const targets: unknown[] = []
  let push: ((snapshot: Studio) => void) | undefined
  const snapshot: Studio = { language: 'zh-CN', seats: [bot, worker, terminalWorker] }
  const ui = panelHarness({
    on(event: string, listener: (snapshot: Studio) => void) {
      if (event === 'studio') push = listener
    },
    async request(name: string, input?: { chat?: boolean }) {
      if (name === 'getState') return snapshot
      assert.equal(name, 'focusTarget')
      targets.push(input)
      return canOpen && (input?.chat ? 'chat' : true)
    }
  })
  try {
    await ui.mount()
    const header = ui.doc.body.innerHTML.match(/<header>(.*?)<\/header>/s)?.[1]
    assert.ok(header)
    assert.deepEqual(
      Array.from(header.matchAll(/<button\b[^>]*\bid="([^"]+)"/g), (button) => button[1]),
      ['count', 'bell']
    )
    assert.equal(/\b(?:live|demo)\b/i.test(header), false)
    const desk = (id: string) => ui.tags.get('main')!.querySelectorAll('.desk').find((el) => el.dataset.key === id)!
    const notice = ui.ids.get('notice')!
    const toast = ui.doc.querySelector('#toast')!
    for (const target of [
      { id: bot.id, terminal: false, chat: true },
      { id: worker.id, terminal: false, chat: false },
      { id: terminalWorker.id, terminal: true, chat: false }
    ]) {
      const button = desk(target.id)
      assert.equal(button.hasAttribute('title'), false)
      button.fire('pointerenter')
      assert.equal(ui.doc.querySelector('#desk-tip')!.hidden, false)
      button.fire('click')
      assert.deepEqual(targets.at(-1), target)
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(ui.doc.querySelector('#desk-tip')!.hidden, true)
      assert.equal(ui.doc.querySelectorAll('dialog[open]').length, 0)
      assert.equal(toast.hidden, true)
    }

    for (const [language, noWorkspace, noChat, chatOpened] of [
      ['zh-CN', '无法打开所在工作区', '目标会话已失效', '已打开会话'],
      ['en', 'Cannot open workspace', 'Chat unavailable', 'Chat opened']
    ] as const) {
      push?.({ ...snapshot, language })
      canOpen = false
      desk(worker.id).fire('click')
      // 等待请求与面板挂在其后的失败处理完成。
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(ui.doc.querySelectorAll('dialog[open]').length, 0)
      assert.equal(toast.hidden, false)
      assert.equal(toast.textContent, noWorkspace)

      desk(bot.id).fire('click')
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(ui.doc.querySelectorAll('dialog[open]').length, 0)
      assert.equal(toast.hidden, false)
      assert.equal(toast.textContent, noChat)

      canOpen = true
      ui.ids.get('bell')!.fire('click')
      assert.equal(notice.open, true)
      const activeTimers = new Set(ui.scheduled.keys())
      notice.querySelector('article button')!.fire('click')
      assert.deepEqual(targets.at(-1), { id: bot.id, terminal: false, chat: true, itemId: 'approval' })
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(ui.tags.get('output')!.textContent, chatOpened)
      // 手动推进铃铛反馈结束的计时器，再由 cleanup 检查轮询、绘制及 toast 定时器均已清理。
      const [feedback] = [...ui.scheduled.entries()].filter(([id]) => !activeTimers.has(id))
      assert.ok(feedback)
      ui.scheduled.delete(feedback[0])
      feedback[1]()
      assert.equal(notice.open, false)
    }
    assert.equal(targets.length, 9)
  } finally {
    ui.cleanup()
  }
})
