import { assert, test } from 'orca/testing'
import { caption, focusMessage, identity, panelLocale, speech } from '../panel/presentation'
import { deskTooltip } from '../panel/tooltip'
import { deskCell, projectColumns } from '../pixel/layout'
import { languageSetting, messages, resolveLocale } from '../shared/i18n'
import type { Action, Seat, Status, Studio } from '../shared/protocol'
import { panelHarness } from './panel-harness'

const CJK = /[\u4e00-\u9fff]/

function englishStudio(now: number): Studio {
  const lead: Seat = {
    id: 'bot-nova',
    name: 'Nova Lead',
    role: 'Bot',
    title: 'Nightly Release Check',
    model: 'antigravity',
    needs: ['Approve deploy window'],
    items: [{ id: 'item-1', chat: { id: 'chat-1', title: 'Deploy Thread' } }],
    waitingSince: now - 90000,
    state: 'working',
    source: 'Home',
    action: 'thinking',
    started: now - 480000,
    chat: { id: 'home-chat', title: 'Nova Main Chat' }
  }
  const scout: Seat = {
    id: 'bot-echo',
    name: 'Echo Scout',
    role: 'Bot',
    title: 'Idle Watch',
    model: 'antigravity',
    state: 'idle',
    action: 'thinking',
    source: 'Home'
  }
  const cases: [string, string, Status, Action, string][] = [
    ['w-code', 'claude-opus-5-5', 'working', 'coding', 'Implement starlight router'],
    ['w-read', 'gpt-6.3-astra', 'working', 'reading', 'Review telemetry parser'],
    ['w-run', 'gemini-4-neon', 'working', 'running', 'Test harbor integration'],
    ['w-search', 'gemini-4-carbon', 'working', 'searching', 'Research queue latency'],
    ['w-think', 'gpt-6.2-sol', 'working', 'thinking', 'Plan cache eviction'],
    ['w-wait', 'claude-sonnet-5-5', 'waiting', 'thinking', 'Confirm schema migration'],
    ['w-block', 'claude-haiku', 'blocked', 'thinking', 'Blocked on staging token'],
    ['w-done', 'gemini-4-hydrogen', 'completed', 'thinking', 'Recheck release notes'],
    ['w-fail', 'gpt-6.3-astra', 'failed', 'thinking', 'Verify rollback script'],
    ['w-idle', 'codex', 'idle', 'thinking', 'Standby worker'],
    ['w-pause', 'claude-opus-5-5', 'paused', 'thinking', 'Paused migration']
  ]
  const workers: Seat[] = cases.map(([id, model, state, action, title], index) => ({
    id,
    project: index < 6 || id === 'w-idle' || id === 'w-pause' ? 'beacon-core' : 'harbor-sync',
    owner: lead.id,
    name: index < 6 || id === 'w-idle' || id === 'w-pause' ? 'beacon-core' : 'harbor-sync',
    role: 'Worker',
    branch: 'main',
    model,
    title,
    state,
    action,
    effort: 'medium',
    started: now - (index + 1) * 120000,
    stateSince: now - 90000,
    path: '/workspace/' + (index < 6 ? 'beacon-core' : 'harbor-sync'),
    source: 'Nova Lead · Home'
  }))
  const agent: Seat = {
    id: 'agent-pty',
    project: 'beacon-core',
    name: 'beacon-core',
    role: 'Agent',
    branch: 'main',
    model: 'codex',
    title: 'Interactive shell',
    state: 'working',
    action: 'running',
    terminalId: 'term-9',
    started: now - 60000,
    source: 'Terminal'
  }
  return {
    language: 'en',
    warning: 'Host · Bot CLI',
    seats: [lead, scout, ...workers, agent]
  }
}

test('languageSetting 与 resolveLocale 按优先级与回退规则解析中英文', () => {
  assert.equal(languageSetting('zh-CN'), 'zh-CN')
  assert.equal(languageSetting('en'), 'en')
  assert.equal(languageSetting('auto'), 'auto')
  for (const invalid of [undefined, null, '', 'zh', 'zh-TW', 'en-US', 'ja-JP', 42]) {
    assert.equal(languageSetting(invalid), 'auto')
  }

  // 显式指定优先于环境语言。
  assert.equal(resolveLocale('zh-CN', ['en-US']), 'zh-CN')
  assert.equal(resolveLocale('en', ['zh-CN']), 'en')

  // auto / 缺省 / 非法值按首选语言解析，不因备选列表中包含中文而切中文。
  for (const zh of ['zh', 'zh-CN', 'zh-Hans', 'zh-TW', 'ZH-cn', ['zh-Hant', 'en-US'], ['', 'zh-CN']]) {
    assert.equal(resolveLocale('auto', zh), 'zh-CN')
    assert.equal(resolveLocale(undefined, zh), 'zh-CN')
    assert.equal(resolveLocale('invalid', zh), 'zh-CN')
  }
  for (const nonZh of ['en', 'en-US', 'ja-JP', '', ['en-US', 'zh-CN'], ['ja-JP', 'zh'], []]) {
    assert.equal(resolveLocale('auto', nonZh), 'en')
    assert.equal(resolveLocale(undefined, nonZh), 'en')
    assert.equal(resolveLocale('invalid', nonZh), 'en')
  }
  assert.equal(resolveLocale(), 'en')
})

test('orca-plugin.json 声明合法的 language 设置', async () => {
  const fs = (await import('node:fs' as string)) as {
    readFileSync(file: URL, encoding: 'utf8'): string
  }
  const manifest = JSON.parse(fs.readFileSync(new URL('../../orca-plugin.json', import.meta.url), 'utf8'))
  const setting = manifest.contributes?.settings?.find((item: { key?: string }) => item.key === 'language')
  assert.ok(setting)
  assert.equal(setting.type, 'string')
  assert.equal(setting.default, 'auto')
  assert.deepEqual(setting.enum, ['auto', 'zh-CN', 'en'])
})

test('英文模式完整渲染零中文残留，且支持 zh-CN 与 en 即时热切换', async () => {
  const snapshot = englishStudio(Date.now())
  let canOpen = true
  let push: ((next: Studio) => void) | undefined
  const ui = panelHarness({
    locale: 'zh-CN',
    on(event: string, listener: (next: Studio) => void) {
      if (event === 'studio') push = listener
    },
    async request(name: string) {
      if (name === 'getState') return snapshot
      if (name === 'focusTarget') return canOpen
      return snapshot
    }
  })
  const g = globalThis as Record<string, unknown>
  const prevNav = Object.getOwnPropertyDescriptor(g, 'navigator')
  let nav = { languages: ['zh-CN', 'en-US'] as string[], language: 'zh-CN' }
  // 即使宿主的 navigator / orca.locale 为中文，显式 language: 'en' 仍必须输出纯英文。
  Object.defineProperty(g, 'navigator', {
    get: () => nav,
    configurable: true
  })

  try {
    await ui.mount()
    const main = ui.tags.get('main')!
    const notice = ui.ids.get('notice')!
    const toast = ui.doc.querySelector('#toast')!
    const tip = ui.doc.querySelector('#desk-tip')!
    const input = ui.tags.get('input')! as unknown as { placeholder: string; getAttribute(k: string): string | null }
    const count = ui.ids.get('count')!
    const bell = ui.ids.get('bell')!
    const warning = ui.ids.get('warning')!

    const collectVisibleText = () => {
      const parts = [
        input.placeholder,
        input.getAttribute('aria-label') ?? '',
        count.textContent,
        count.getAttribute('title') ?? '',
        count.getAttribute('aria-label') ?? '',
        bell.getAttribute('title') ?? '',
        bell.getAttribute('aria-label') ?? '',
        warning.textContent,
        notice.getAttribute('aria-label') ?? '',
        ...main.querySelectorAll('strong, span, small, b, button').map((el) => el.textContent),
        ...notice.querySelectorAll('span, button, output').map((el) => el.textContent)
      ]
      return parts.join('\n')
    }

    const docLang = () => (ui.doc.documentElement as unknown as { lang?: string }).lang
    assert.equal(docLang(), 'en')
    assert.equal(CJK.test(collectVisibleText()), false)
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === 'BOT DESKS'))
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === 'PROJECT ROOMS'))
    assert.ok(main.querySelectorAll('.roomTitle button').some((el) => el.textContent === '◉ by Nova Lead'))

    // 折叠 / 展开站台按钮在英文模式下切换。
    const roomToggle = main.querySelectorAll('.tier').find((el) => el.tagName === 'BUTTON')
    assert.ok(roomToggle)
    assert.equal(roomToggle.querySelector('span')!.textContent, 'Hide rooms ▴')
    roomToggle.fire('click')
    assert.equal(roomToggle.querySelector('span')!.textContent, 'Show rooms ▾')
    roomToggle.fire('click')
    assert.equal(roomToggle.querySelector('span')!.textContent, 'Hide rooms ▴')

    // D-1: en 模式下 idle / paused 工位 .talk 隐藏且保留小写英文状态胶囊，所有工位状态胶囊统一为小写英文。
    for (const [id, badgeText] of [
      ['bot-echo', 'idle'],
      ['w-idle', 'idle'],
      ['w-pause', 'paused'],
      ['w-code', 'coding'],
      ['w-read', 'reading'],
      ['w-run', 'running'],
      ['w-search', 'searching'],
      ['w-wait', 'waiting']
    ] as const) {
      const btn = main.querySelectorAll('.desk').find((el) => el.dataset.key === id)!
      if (id === 'bot-echo' || id === 'w-idle' || id === 'w-pause') {
        assert.equal(btn.querySelector('.talk')!.hidden, true)
        assert.equal(btn.querySelector('.talk')!.textContent, '')
      }
      assert.equal(btn.querySelector('b')!.textContent, badgeText)
    }

    // 房间站台使用 1 worker / N workers 与英文计数胶囊（needs you / waiting / failed / working / done）。
    const roomCards = () =>
      main.querySelectorAll('.stop').map((stop) => ({
        summary: stop.querySelector('small')!.textContent,
        pills: stop.querySelectorAll('b').filter((b) => !b.hidden).map((b) => b.textContent)
      }))
    assert.deepEqual(roomCards(), [
      {
        summary: '9 workers · ⎇ main · Nova Lead',
        pills: ['1 waiting', '6 working']
      },
      {
        summary: '3 workers · ⎇ main · Nova Lead',
        pills: ['1 needs you', '1 failed', '1 done']
      }
    ])

    // 所有工位的 Tooltip 在英文模式下均不含中文。
    for (const desk of main.querySelectorAll('.desk')) {
      desk.fire('pointerenter')
      assert.equal(tip.hidden, false)
      const tipText = [
        ...tip.querySelectorAll('span, div').map((el) => el.textContent),
        tip.querySelector('.px-tip-foot')!.dataset.esc ?? '',
        tip.querySelector('.px-tip-foot')!.dataset.page ?? ''
      ].join('\n')
      assert.equal(CJK.test(tipText), false)
      desk.fire('pointerleave')
    }

    // 铃铛弹窗与跳转失效轻提示在英文模式下均不含中文。
    canOpen = false
    main.querySelectorAll('.desk').find((el) => el.dataset.key === 'w-code')!.fire('click')
    await Promise.resolve()
    await Promise.resolve()
    assert.equal(toast.hidden, false)
    assert.equal(toast.textContent, 'Cannot open workspace')
    assert.equal(CJK.test(toast.textContent), false)

    bell.fire('click')
    assert.equal(notice.open, true)
    assert.equal(CJK.test(collectVisibleText()), false)
    notice.querySelector('h3 button')!.fire('click')
    assert.equal(notice.open, false)

    // 热切换到 zh-CN：标题、按钮、气泡、Tooltip、铃铛与 toast 立即完整切换。
    push?.({ ...snapshot, language: 'zh-CN' })
    assert.equal(docLang(), 'zh-CN')
    assert.equal(input.placeholder, '⌕ 搜索成员')
    assert.equal(count.getAttribute('title'), '工作中 · 点击刷新')
    assert.equal(warning.textContent, '宿主 · Bot 命令行 · 数据不完整')
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === 'Bot 工位'))
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === '项目房间'))
    assert.ok(main.querySelectorAll('.roomTitle button').some((el) => el.textContent === '◉ Nova Lead 派工'))
    assert.equal(toast.textContent, '无法打开所在工作区')

    const codeDesk = main.querySelectorAll('.desk').find((el) => el.dataset.key === 'w-code')!
    codeDesk.fire('pointerenter')
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'coding · 改代码中…')
    assert.equal(tip.querySelector('.px-tip-foot')!.textContent, '▶ 点击打开所在工作区')
    codeDesk.fire('pointerleave')

    const readDesk = main.querySelectorAll('.desk').find((el) => el.dataset.key === 'w-read')!
    readDesk.fire('pointerenter')
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'reading · 翻看文件…')
    readDesk.fire('pointerleave')

    // D-1 & 英文胶囊: zh-CN 模式下状态胶囊仍为小写英文，房间计数胶囊仍为 worker/workers 与英文计数词，暂停 Tooltip 无重复拼接。
    for (const [id, badgeText] of [
      ['bot-echo', 'idle'],
      ['w-idle', 'idle'],
      ['w-pause', 'paused'],
      ['w-code', 'coding'],
      ['w-read', 'reading']
    ] as const) {
      const btn = main.querySelectorAll('.desk').find((el) => el.dataset.key === id)!
      if (id === 'bot-echo' || id === 'w-idle' || id === 'w-pause') {
        assert.equal(btn.querySelector('.talk')!.hidden, true)
        assert.equal(btn.querySelector('.talk')!.textContent, '')
      }
      assert.equal(btn.querySelector('b')!.textContent, badgeText)
    }
    assert.deepEqual(roomCards(), [
      {
        summary: '9 workers · ⎇ main · Nova Lead',
        pills: ['1 waiting', '6 working']
      },
      {
        summary: '3 workers · ⎇ main · Nova Lead',
        pills: ['1 needs you', '1 failed', '1 done']
      }
    ])

    const pausedDesk = main.querySelectorAll('.desk').find((el) => el.dataset.key === 'w-pause')!
    pausedDesk.fire('pointerenter')
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'paused')
    pausedDesk.fire('pointerleave')

    bell.fire('click')
    assert.equal(notice.querySelector('h3 span')!.textContent, '待处理')
    assert.equal(notice.querySelector('article button')!.textContent, '跳转')
    notice.querySelector('h3 button')!.fire('click')

    // 再次热切回 en：不留旧语言缓存。
    push?.({ ...snapshot, language: 'en' })
    assert.equal(docLang(), 'en')
    assert.equal(toast.textContent, 'Cannot open workspace')
    assert.equal(CJK.test(collectVisibleText()), false)
    codeDesk.fire('pointerenter')
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'coding')
    assert.equal(tip.querySelector('.px-tip-foot')!.textContent, '▶ Open workspace')
    codeDesk.fire('pointerleave')

    // 切为 language: 'auto' 后，触发 languagechange 事件应自动跟随 navigator/orca.locale 热更新界面。
    nav = { languages: ['en-US', 'zh-CN'], language: 'zh-CN' }
    push?.({ ...snapshot, language: 'auto' })
    assert.equal(docLang(), 'en')
    nav = { languages: ['', 'zh-CN'], language: 'en-US' }
    ui.windowEvents.get('languagechange')?.({ type: 'languagechange' })
    assert.equal(docLang(), 'zh-CN')
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === 'Bot 工位'))
    nav = { languages: ['en-US'], language: 'zh-CN' }
    ui.windowEvents.get('languagechange')?.({ type: 'languagechange' })
    assert.equal(docLang(), 'en')
    assert.ok(main.querySelectorAll('.tier strong').some((el) => el.textContent === 'BOT DESKS'))

    // 单人项目（无 owner 终端）显示 1 worker 与终端标签。
    push?.({ ...snapshot, language: 'en', seats: [snapshot.seats[0], snapshot.seats.at(-1)!] })
    assert.deepEqual(roomCards(), [
      { summary: '1 worker · ⎇ main · Terminal', pills: ['1 working'] }
    ])
    push?.({ ...snapshot, language: 'zh-CN', seats: [snapshot.seats[0], snapshot.seats.at(-1)!] })
    assert.deepEqual(roomCards(), [
      { summary: '1 worker · ⎇ main · 终端', pills: ['1 working'] }
    ])
  } finally {
    if (prevNav) Object.defineProperty(g, 'navigator', prevNav)
    else delete g.navigator
    ui.cleanup()
  }
})

test('280 / 320 / 520 px 下英文气泡与名牌标签不溢出工位宽度', () => {
  const snapshot = englishStudio(Date.now())
  const textWidth = (text: string, fontSize: number) =>
    Array.from(text).length * (fontSize * 0.61)

  for (const viewport of [280, 320, 520]) {
    const width = (viewport - 12) / 2
    for (const hall of [false, true]) {
      const cols = hall ? (viewport >= 520 ? 4 : 2) : projectColumns(viewport)
      const seats = hall ? snapshot.seats.filter((s) => s.role === 'Bot') : snapshot.seats.filter((s) => s.role !== 'Bot')
      seats.forEach((seat, index) => {
        const { span, compact } = deskCell(width, cols, index % cols, hall)
        const { label, pill } = caption(seat, compact, 'en')
        const talk = speech(seat, 'en')
        const labelFont = compact ? 9 : 10
        const talkFont = compact ? 9 : 10
        assert.equal(textWidth(talk, talkFont) + 6 <= span, true, `${viewport}px talk overflow: ${talk}`)
        assert.equal(textWidth(pill, 10) + 8 <= span, true, `${viewport}px pill overflow: ${pill}`)
        if (!hall) {
          assert.equal(textWidth(label, labelFont) <= span, true, `${viewport}px label overflow: ${label}`)
        }
      })
    }
  }

  assert.equal(identity(snapshot.seats[0], 'en'), 'Lead Bot')
  assert.equal(focusMessage(true, false, 'en'), 'Opened')
  assert.equal(focusMessage(false, true, 'en'), 'Terminal unavailable. Refresh and try again.')
})

test('D-1 idle 与 paused 在中英文下 speech 均为空串', () => {
  const snapshot = englishStudio(Date.now())
  const idleWorker = snapshot.seats.find((s) => s.id === 'w-idle')!
  const pausedWorker = snapshot.seats.find((s) => s.id === 'w-pause')!
  for (const locale of ['en', 'zh-CN'] as const) {
    assert.equal(speech(idleWorker, locale), '')
    assert.equal(speech(pausedWorker, locale), '')
  }
})

test('D-2 Recheck 任务识别在英文下为 Recheck、中文下为复审', () => {
  const worker = englishStudio(Date.now()).seats.find((s) => s.id === 'w-done')!
  assert.equal(identity({ ...worker, title: 'Recheck release notes' }, 'en'), 'Recheck')
  assert.equal(identity({ ...worker, title: 'Recheck release notes' }, 'zh-CN'), '复审')
})

test('S-1/S-2 auto 优先级、单参 tooltip.refresh 与 languagechange 即时响应', async () => {
  const snapshot = { ...englishStudio(Date.now()), language: 'auto' as const }
  let nav = { languages: ['', 'zh-Hans'] as string[], language: 'en-US' }
  const ui = panelHarness({
    locale: 'en',
    on() {},
    async request(name: string) {
      return name === 'getState' ? snapshot : true
    }
  })
  const g = globalThis as Record<string, unknown>
  const prevNav = Object.getOwnPropertyDescriptor(g, 'navigator')
  Object.defineProperty(g, 'navigator', {
    get: () => nav,
    configurable: true
  })

  try {
    ui.install()
    // 1. navigator.languages（跳过首项空串）-> navigator.language -> orca.locale
    assert.equal(panelLocale('auto'), 'zh-CN')
    nav = { languages: ['en-US', 'zh-CN'], language: 'zh-CN' }
    assert.equal(panelLocale('auto'), 'en')
    nav = { languages: [], language: 'zh-TW' }
    assert.equal(panelLocale('auto'), 'zh-CN')
    nav = { languages: [], language: '' }
    ;(g.orca as { locale?: string }).locale = 'zh-CN'
    assert.equal(panelLocale('auto'), 'zh-CN')

    // 2. 单参 deskTooltip.refresh(next) 与 panelLocale 一致
    const root = ui.tags.get('main')!
    const desk = root.appendChild(ui.doc.createElement('button'))
    desk.className = 'desk'
    desk.dataset.key = 'w-code'
    desk.rect = { top: 240, bottom: 340, left: 20, width: 80, height: 100 }
    const tooltip = deskTooltip(root as unknown as HTMLElement)
    const tip = ui.doc.querySelector('#desk-tip')!
    tip.rect.height = 120
    tooltip.refresh(snapshot)
    desk.fire('pointerenter')
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'coding · 改代码中…')

    nav = { languages: ['en-US'], language: 'en-US' }
    ;(g.orca as { locale?: string }).locale = 'en'
    tooltip.refresh(snapshot)
    assert.equal(tip.querySelector('.px-tag')!.textContent, 'coding')
    desk.fire('pointerleave')
  } finally {
    if (prevNav) Object.defineProperty(g, 'navigator', prevNav)
    else delete g.navigator
    ui.cleanup()
  }
})
