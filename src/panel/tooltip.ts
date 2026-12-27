import { messages } from '../shared/i18n'
import type { Seat, Studio } from '../shared/protocol'
import { caption, panelLocale, speech, urgent } from './presentation'

const styles = `
.px-tip{--tone:#60a5fa;position:fixed;inset:auto;z-index:3;pointer-events:none;margin:0;padding:0;width:min(296px,100% - 16px);max-height:min(var(--available),100% - 16px);overflow:visible;overflow-wrap:anywhere;background:#121524;color:#e5e9f7;border:2px solid var(--tone);box-shadow:0 0 0 2px #0b0d17,0 6px #070912bb,inset 0 0 0 1px #242a44;font:11px/1.45 Menlo,monospace}
.px-tip:not([hidden]){display:flex;flex-direction:column}
.px-tip:is([data-tone=waiting],[data-tone=blocked],[data-tone=failed]){--tone:#fb7185}
.px-tip:is([data-tone=reading],[data-tone=searching]){--tone:#f6d35b}
.px-tip[data-tone=done]{--tone:#58d19b}
.px-tip:is([data-tone=idle],[data-tone=paused]){--tone:#b1b9d1}
.px-tip-head{display:flex;gap:6px;align-items:center;padding:6px 9px;background:#1b2036;border-bottom:2px solid #2b3252;color:#f8fafc;font-weight:bold}
.px-tip-head::before{content:'';flex:none;width:6px;height:6px;background:var(--tone);box-shadow:0 0 0 1px #0b0d17}
.px-tag{margin-left:auto;flex:none;max-width:65%;font-size:10px;padding:1px 5px;color:var(--tone);border:1px solid;background:#121524}
.px-tip-body{overflow:hidden;padding:7px 9px}
.px-tip-body>:empty{display:none}
.px-meta{display:flex;flex-wrap:wrap;gap:4px;color:#bac6df;font-size:10px}
.px-meta span{background:#1b2036;padding:1px 5px;border:1px solid #2c3352}
.px-task,.px-info,.px-alert{margin-top:4px;white-space:pre-line}
.px-info{font-size:10px;color:#aebbd6}
.px-alert{background:#fb718524;border-left:3px solid #fb7185;padding:3px 6px;color:#fecdd3}
.px-tip-foot{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;padding:4px 9px;border-top:1px dashed #333b5c;background:#171b2e;color:#f6d35b;font-size:10px}
.px-tip-foot::after{content:attr(data-esc);color:#99a6c5}
.px-tip[data-overflow] .px-tip-foot::after{content:attr(data-page)}
.px-tip::after{content:'';position:absolute;bottom:-8px;left:var(--arrow-x);width:10px;height:6px;transform:translateX(-50%);background:var(--tone);clip-path:polygon(0 0,100% 0,100% 2px,80% 2px,80% 4px,60% 4px,60% 6px,40% 6px,40% 4px,20% 4px,20% 2px,0 2px)}
.px-tip[data-side=below]::after{top:-8px;bottom:auto;transform:translateX(-50%) scaleY(-1)}
`

// 工作目录不进入卡片。标题、来源等自由文本也可能夹带本机绝对路径。
function display(value = '') {
  // 「…」也可能是已替换的工作目录。空格后仍有目录分隔符时才继续匹配，保留路径后的说明。
  return value.trim().replace(
    /(?:file:\/\/|[~…]|(?<![a-z])[a-z]:|(?<![\p{L}\p{N}_./-]))[\\/][^\s，。；、）」]+(?: [^\s，。；、）」\\/:]+[\\/][^\s，。；、）」]+)*/giu,
    (path) => {
      if (!path.startsWith('/') || /^\/[^/]+\/[^/]/u.test(path)) return '…'
      // 单段斜杠词组只识别明确的系统根目录。
      return /^\/(?:Users|Applications|Library|System|Volumes|private|home|root|tmp|var|etc|usr|opt|bin|sbin|mnt|dev|srv)\/?$/iu.test(path)
        ? '…'
        : path
    }
  )
}

export function deskTooltip(root: HTMLElement) {
  const style = document.createElement('style')
  style.textContent = styles
  document.head.append(style)
  const tip = document.createElement('div')
  tip.id = 'desk-tip'
  tip.className = 'px-tip'
  tip.hidden = true
  tip.setAttribute('role', 'tooltip')
  tip.setAttribute('popover', 'manual')
  tip.innerHTML = `<div class="px-tip-head"><span></span><span class="px-tag"></span></div>
    <div class="px-tip-body"><div class="px-meta"></div><div class="px-task"></div>
    <div class="px-alert"></div><div class="px-info"></div></div><div class="px-tip-foot"></div>`
  document.body.append(tip)
  const body = tip.querySelector<HTMLElement>('.px-tip-body')!
  const meta = tip.querySelector('.px-meta')!
  let anchor: HTMLButtonElement | undefined
  let focusY: number | undefined
  let state: Studio = { seats: [] }

  let locale = panelLocale()
  function content(s: Seat) {
    const t = messages[locale]
    const bot = s.role === 'Bot'
    const { label, pill } = caption(s, false, locale)
    const text = (value: string) => display(s.path ? value.replaceAll(s.path, '…') : value)
    const title = text(s.title)
    const talk = speech({ ...s, title }, locale)
    const now = Date.now()
    const elapsed =
      s.started !== undefined
        ? Math.max(0, Math.floor(((s.finished ?? now) - s.started) / 60000)) + t.minutes
        : ''
    tip.dataset.tone = pill
    tip.querySelector('.px-tip-head span')!.textContent = text(bot ? s.name : label)
    const detail = Boolean(talk) && talk !== title && talk.replace(/[.!]+$/, '').toLowerCase() !== pill
    tip.querySelector('.px-tag')!.textContent = detail ? pill + ' · ' + talk : pill
    const tags = [
      bot ? t.residentBot : s.project,
      !bot && s.branch?.trim() ? '⎇ ' + s.branch.trim() : '',
      s.model,
      s.effort
    ]
    meta.replaceChildren()
    for (const tag of tags) {
      if (!tag?.trim() || display(tag) !== tag.trim()) continue
      const span = document.createElement('span')
      span.textContent = tag.trim()
      meta.append(span)
    }
    const task = title && (!bot || title !== s.name) && !s.needs?.includes(s.title)
    tip.querySelector('.px-task')!.textContent = task ? t.task + title : ''
    tip.querySelector('.px-alert')!.textContent = s.needs?.length
      ? (urgent(s, now) ? '!!' : '!') + ' ' + t.attention + ' ×' + s.needs.length + '\n' + s.needs.map(text).join('\n')
      : ''
    tip.querySelector('.px-info')!.textContent = [
      [s.state !== pill && t.status[s.state], elapsed].filter(Boolean).join(' · '),
      s.source && t.source + text(s.source),
      bot && s.chat?.title && t.chat + text(s.chat.title)
    ].filter(Boolean).join('\n')
    const foot = tip.querySelector<HTMLElement>('.px-tip-foot')!
    foot.dataset.esc = t.esc
    foot.dataset.page = t.page
    foot.textContent = '▶ ' + (bot ? t.openChat : s.terminalId ? t.focus : t.openWorkspace)
  }

  function hide() {
    if (!anchor) return
    anchor.removeAttribute('aria-describedby')
    anchor = undefined
    tip.hidden = true
    tip.hidePopover?.()
    body.scrollTop = 0
  }
  function refresh(next: Studio, language = panelLocale(next.language)) {
    locale = language
    state = next
    if (!anchor) return
    const seat = state.seats.find((s) => s.id === anchor?.dataset.key)
    if (!seat || anchor.disabled || !anchor.isConnected || document.hidden) return hide()
    const rect = anchor.getBoundingClientRect()
    const { clientWidth: width, clientHeight: height } = document.documentElement
    if (!rect.width || rect.bottom <= 0 || rect.top >= height) return hide()
    content(seat)
    // 长任务在卡片正文内翻页，保留工位和两端提示的可见空间。
    const space = Math.max(rect.top, height - rect.bottom) - 18
    tip.style.setProperty('--available', Math.max(130, Math.floor(space)) + 'px')
    if (tip.hidden) {
      tip.hidden = false
      tip.showPopover?.()
    }
    // 使用面板实际可用宽度，排除非覆盖式滚动条。两侧都放不下时选空间较大的一侧。
    const center = rect.left + rect.width / 2
    const w = tip.offsetWidth
    const h = Math.ceil(tip.getBoundingClientRect().height)
    const left = Math.max(8, Math.min(Math.round(center - w / 2), width - w - 8))
    const below = rect.top < h + 18 && height - rect.bottom > rect.top
    const top = below ? rect.bottom + 10 : rect.top - h - 10
    tip.dataset.side = below ? 'below' : 'above'
    tip.style.left = left + 'px'
    tip.style.top = Math.max(8, Math.min(Math.round(top), height - h - 8)) + 'px'
    tip.style.setProperty('--arrow-x', center - left - tip.clientLeft + 'px')
    tip.toggleAttribute('data-overflow', body.scrollHeight > body.clientHeight)
  }

  function show(event: Event) {
    const btn = event.target
    if (!(btn instanceof HTMLButtonElement) || !btn.matches('.desk:enabled')) return
    if (event.type === 'focus' && !btn.matches(':focus-visible')) return
    if (btn !== anchor) hide()
    anchor = btn
    focusY = event.type === 'focus' ? window.scrollY : undefined
    btn.setAttribute('aria-describedby', tip.id)
    refresh(state, locale)
  }
  function leave(event: Event) {
    if (event.target === anchor) hide()
  }
  root.addEventListener('pointerenter', show, true)
  root.addEventListener('pointerleave', leave, true)
  root.addEventListener('focus', show, true)
  root.addEventListener('blur', leave, true)
  root.addEventListener('click', hide, true)
  // Tab 自动把工位滚入视口后才触发 focus，随后补发的 scroll 不应关掉新卡片。
  window.addEventListener('scroll', () => {
    if (window.scrollY !== focusY) hide()
  })
  document.addEventListener('keydown', (event) => {
    if (!anchor) return
    if (event.key === 'Escape') hide()
    if (tip.hasAttribute('data-overflow') && ['PageUp', 'PageDown'].includes(event.key)) {
      event.preventDefault()
      body.scrollTop += (event.key === 'PageUp' ? -1 : 1) * (body.clientHeight - 16)
    }
  })
  return { refresh, hide }
}
