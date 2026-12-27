import { assert, test } from 'orca/testing'
import { deskTooltip } from '../panel/tooltip'
import type { Seat } from '../shared/protocol'
import { studioSeats } from './fixtures'
import { panelHarness } from './panel-harness'

function mountTooltip() {
  const harness = panelHarness()
  harness.install()
  const root = harness.tags.get('main')!
  const desk = root.appendChild(harness.doc.createElement('button'))
  desk.className = 'desk'
  desk.rect = { top: 240, bottom: 340, left: 20, width: 80, height: 100 }
  const tooltip = deskTooltip(root as unknown as HTMLElement)
  const tip = harness.doc.querySelector('#desk-tip')!
  tip.rect.height = 120
  return { ...harness, desk, tip, tooltip }
}

test('像素提示保留 Bot 待拍板提醒、状态色、元信息和直达入口，隐藏标题等字段中的路径', () => {
  const ui = mountTooltip()
  try {
    const now = Date.now()
    const bot = studioSeats(now)[0]
    const path = '/Users/alex/private-repo'
    const seat: Seat = {
      ...bot,
      path,
      title: '夜间版本发布 ' + path + '/task',
      needs: ['确认发布窗口 file:///Users/alex/secret'],
      source: '管理处 C:\\Users\\alex\\hidden',
      chat: { id: 'home', title: '主聊天 ~/.orca/bots/private' },
      effort: ' '
    }
    ui.desk.dataset.key = seat.id
    ui.tooltip.refresh({ language: 'zh-CN', seats: [seat] })
    ui.desk.fire('pointerenter')
    assert.equal(ui.tip.hidden, false)
    assert.equal(ui.tip.dataset.tone, 'waiting')
    assert.equal(ui.tip.querySelector('.px-tip-head span')!.textContent, '月兔领航员')
    assert.equal(ui.tip.querySelector('.px-tag')!.textContent, 'waiting · 等你拍板！')
    assert.match(ui.tip.querySelector('.px-alert')!.textContent, /^!! 待拍板 ×1\n确认发布窗口/)
    assert.match(ui.tip.querySelector('.px-task')!.textContent, /夜间版本发布/)
    const info = ui.tip.querySelector('.px-info')!.textContent
    assert.match(info, /来源　管理处/)
    assert.match(info, /会话　主聊天/)
    assert.deepEqual(
      ui.tip.querySelectorAll('.px-meta span').map((el) => el.textContent),
      ['Bot 常驻', 'antigravity']
    )
    const visibleText = ui.tip.querySelectorAll('span, div').map((el) => el.textContent).join('\n')
    assert.equal(/private-repo|[\\/]Users[\\/]|file:\/\/|\.orca[\\/]bots/.test(visibleText), false)
    assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ 点击直接打开 Bot 主聊天')

    ui.tooltip.refresh({ language: 'en', seats: [seat] })
    assert.equal(ui.tip.querySelector('.px-tag')!.textContent, 'waiting · Needs you')
    assert.match(ui.tip.querySelector('.px-alert')!.textContent, /^!! Needs you ×1\n确认发布窗口/)
    assert.match(ui.tip.querySelector('.px-info')!.textContent, /Source · 管理处 …\nChat · 主聊天 …/)
    assert.deepEqual(
      ui.tip.querySelectorAll('.px-meta span').map((el) => el.textContent),
      ['Resident Bot', 'antigravity']
    )
    assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ Open main Bot chat')

    ui.tooltip.refresh({ language: 'zh-CN', seats: [{ ...seat, needs: [] }] })
    assert.equal(ui.tip.dataset.tone, 'working')
    assert.equal(ui.tip.querySelector('.px-alert')!.textContent, '')
  } finally {
    ui.cleanup()
  }
})

test('Worker 像素提示随工作、改代码、完成及失败更新，脱敏项目名后仍可直达', () => {
  const ui = mountTooltip()
  try {
    const now = Date.now()
    const worker = {
      ...studioSeats(now)[2],
      title: '实现灯塔切换',
      source: '派工来源',
      chat: { id: 'worker-chat', title: '实现会话' }
    }
    ui.desk.dataset.key = worker.id
    const cases = [
      ['working', 'thinking', 'thinking', '', 'thinking', 'thinking', '工作中', 'Working'],
      ['working', 'coding', 'coding', '改代码中…', 'coding · 改代码中…', 'coding', '工作中', 'Working'],
      ['completed', 'thinking', 'done', '搞定，歇会儿', 'done · 搞定，歇会儿', 'done', '已完成', 'Completed'],
      ['failed', 'thinking', 'failed', '遇到报错！', 'failed · 遇到报错！', 'failed · Error!', '失败', 'Failed']
    ] as const
    for (const [state, action, tone, _speech, zhTag, enTag, zhState, enState] of cases) {
      ui.tooltip.refresh({ language: 'zh-CN', seats: [{ ...worker, state, action }] })
      ui.desk.fire('pointerenter')
      assert.equal(ui.tip.dataset.tone, tone)
      const zhInfo = ui.tip.querySelector('.px-info')!.textContent
      assert.match(zhInfo, state === tone ? /^\d+ 分钟/ : new RegExp('^' + zhState + ' · \\d+ 分钟'))
      assert.equal(zhInfo.split('\n').slice(1).join('\n'), '来源　派工来源')
      assert.equal(ui.tip.querySelector('.px-tag')!.textContent, zhTag)
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, '任务　实现灯塔切换')
      assert.deepEqual(
        ui.tip.querySelectorAll('.px-meta span').map((el) => el.textContent),
        ['lantern-lab', '⎇ main', 'gpt-6.3-astra', 'medium']
      )
      assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ 点击打开所在工作区')

      ui.tooltip.refresh({ language: 'en', seats: [{ ...worker, state, action }] })
      const enInfo = ui.tip.querySelector('.px-info')!.textContent
      assert.match(enInfo, state === tone ? /^\d+ min/ : new RegExp('^' + enState + ' · \\d+ min'))
      assert.equal(enInfo.split('\n').slice(1).join('\n'), 'Source · 派工来源')
      assert.equal(ui.tip.querySelector('.px-tag')!.textContent, enTag)
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, 'Task · 实现灯塔切换')
      assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ Open workspace')
    }
    ui.tooltip.refresh({ language: 'zh-CN', seats: [{ ...worker, project: '/Users/alex/secret', branch: ' ' }] })
    assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ 点击打开所在工作区')
    assert.deepEqual(
      ui.tip.querySelectorAll('.px-meta span').map((el) => el.textContent),
      ['gpt-6.3-astra', 'medium']
    )
  } finally {
    ui.cleanup()
  }
})

test('带真实终端的 Worker 和 Agent 工位提示可聚焦终端', () => {
  const ui = mountTooltip()
  try {
    const worker = studioSeats(Date.now())[2]
    ui.desk.dataset.key = worker.id
    for (const role of ['Worker', 'Agent'] as const) {
      const seat = { ...worker, role, terminalId: 'term-1' }
      ui.tooltip.refresh({ language: 'zh-CN', seats: [seat] })
      ui.desk.fire('pointerenter')
      assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ 点击聚焦该终端')
      ui.tooltip.refresh({ language: 'en', seats: [seat] })
      assert.equal(ui.tip.querySelector('.px-tip-foot')!.textContent, '▶ Focus terminal')
    }
  } finally {
    ui.cleanup()
  }
})

test('Tooltip 完整保留中文标题和分支中的斜杠词组', () => {
  const ui = mountTooltip()
  try {
    const worker = studioSeats(Date.now())[2]
    ui.desk.dataset.key = worker.id
    for (const title of ['修复刷新/下班动画', '月台/星图/指引']) {
      const seat = { ...worker, title, branch: '修复/登录' }
      ui.tooltip.refresh({ language: 'zh-CN', seats: [seat] })
      ui.desk.fire('pointerenter')
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, '任务　' + title)
      assert.ok(ui.tip.querySelectorAll('.px-meta span').some((tag) => tag.textContent === '⎇ 修复/登录'))
      ui.tooltip.refresh({ language: 'en', seats: [seat] })
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, 'Task · ' + title)
    }
  } finally {
    ui.cleanup()
  }
})

test('Tooltip 完整脱敏含空格的 macOS 和 Windows 路径，保留路径前后的说明', () => {
  const ui = mountTooltip()
  try {
    const worker = studioSeats(Date.now())[2]
    ui.desk.dataset.key = worker.id
    for (const [title, redacted] of [
      ['写入 /Users/alex/Moon Atlas/secret/report.md 完成', '写入 … 完成'],
      [String.raw`查看 C:\Users\alex\Moon Atlas\secret.json 配置`, '查看 … 配置']
    ]) {
      ui.tooltip.refresh({ language: 'zh-CN', seats: [{ ...worker, title }] })
      ui.desk.fire('pointerenter')
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, '任务　' + redacted)
      const visible = ui.tip.querySelectorAll('span, div').map((el) => el.textContent).join('\n')
      assert.equal(/Moon Atlas|[\\/]Users[\\/]|report\.md|secret\.json/.test(visible), false)
      ui.tooltip.refresh({ language: 'en', seats: [{ ...worker, title }] })
      assert.equal(ui.tip.querySelector('.px-task')!.textContent, 'Task · ' + redacted)
    }
  } finally {
    ui.cleanup()
  }
})

for (const width of [280, 320, 520]) {
  test(`${width}px 像素提示优先放上方，空间不足向下翻转，两侧钳制且箭头对准工位`, () => {
    const ui = mountTooltip()
    try {
      const bot = studioSeats(Date.now())[0]
      ui.desk.dataset.key = bot.id
      ui.doc.documentElement.clientWidth = width
      ui.tip.offsetWidth = Math.min(296, width - 16)
      for (const [deskLeft, deskTop, side, expectedLeft] of [
        [0, 220, 'above', 8],
        [width - 60, 35, 'below', width - ui.tip.offsetWidth - 8]
      ] as const) {
        ui.desk.rect = { top: deskTop, bottom: deskTop + 100, left: deskLeft, width: 60, height: 100 }
        ui.tooltip.refresh({ seats: [bot] })
        ui.desk.fire('pointerenter')
        const left = parseFloat(ui.tip.style.left)
        assert.equal(ui.tip.dataset.side, side)
        assert.equal(left, expectedLeft)
        assert.equal(parseFloat(ui.tip.style.top), side === 'above' ? deskTop - 120 - 10 : deskTop + 100 + 10)
        assert.equal(left + ui.tip.clientLeft + parseFloat(ui.tip.properties.get('--arrow-x')!), deskLeft + 30)
      }
    } finally {
      ui.cleanup()
    }
  })
}

test('Escape、指针离场与页面滚动均隐藏 Tooltip，并清除工位的无障碍关联', () => {
  const ui = mountTooltip()
  try {
    const bot = studioSeats(Date.now())[0]
    ui.desk.dataset.key = bot.id
    ui.tooltip.refresh({ seats: [bot] })
    for (const dismiss of [
      () => ui.documentEvents.get('keydown')!({ type: 'keydown', key: 'Escape' }),
      () => ui.desk.fire('pointerleave'),
      () => {
        ui.window.scrollY = 24
        ui.windowEvents.get('scroll')!({ type: 'scroll' })
      }
    ]) {
      ui.desk.fire('pointerenter')
      assert.equal(ui.tip.hidden, false)
      assert.equal(ui.desk.getAttribute('aria-describedby'), 'desk-tip')
      dismiss()
      assert.equal(ui.tip.hidden, true)
      assert.equal(ui.desk.hasAttribute('aria-describedby'), false)
    }
  } finally {
    ui.cleanup()
  }
})
