import { messages, resolveLocale, type Language, type Locale } from '../shared/i18n'
import { active, avatar, family, taskRole, type Seat, type Studio } from '../shared/protocol'
import type { Sprite } from '../pixel/characters'

export function panelLocale(setting?: Language) {
  const browser = globalThis.navigator
  return resolveLocale(setting, [...(browser?.languages ?? []), browser?.language ?? '', orca.locale ?? ''])
}

// 只把造型与动作需要的标量交给画布，提醒按墙钟时间判断。
export function toSprite(s: Seat, now = Date.now()): Sprite {
  return {
    id: s.id,
    bot: s.role === 'Bot',
    family: family(s.model),
    avatar: avatar(s.model),
    state: s.state,
    action: s.action,
    needsCount: s.needs?.length ?? 0,
    urgent: urgent(s, now)
  }
}

export function badge(s: Seat) {
  const k = avatar(s.model)
  if (s.role === 'Bot') return 'Bot'
  if (s.model.toLowerCase() === 'antigravity') return 'Agy'
  if (['terminal', 'codex', 'gemini', 'claude'].includes(k)) return s.model
  const version = s.model.match(/-(\d+)-(\d+)$/)
  return k[0].toUpperCase() + k.slice(1) + (version ? ' ' + version[1] + '.' + version[2] : '')
}
export function nameplate(s: Seat) {
  return {
    project: s.role === 'Bot' ? s.name : s.project || '—',
    branch: s.role === 'Bot' ? '' : s.branch ? '⎇ ' + s.branch : '⎇ —'
  }
}

export function refreshDelay(seats: Seat[]) {
  return seats.some(active) ? 2500 : 4000
}
export function panelTiming(state: Studio, hidden: boolean) {
  return { draw: !hidden, delay: hidden ? 0 : refreshDelay(state.seats) }
}
export function reminders(seats: Seat[]) {
  return seats.flatMap((seat) => {
    if (seat.role === 'Bot' && seat.needs?.length)
      return seat.needs.map((title, i) => ({ seat, title, itemId: seat.items?.[i]?.id }))
    return ['blocked', 'waiting', 'failed'].includes(seat.state)
      ? [{ seat, title: seat.title, itemId: undefined }]
      : []
  })
}
export function urgent(s: Seat, now: number) {
  const since = s.waitingSince ?? s.stateSince
  return since !== undefined && now - since > 60000
}

export function identity(s: Seat, locale: Locale = 'zh-CN') {
  const t = messages[locale]
  if (s.role === 'Bot') return t.coordinator
  if (s.role === 'Agent') return t.terminal
  const role = taskRole(s.title) ?? s.specialty
  return role ? t[role] : t.developer
}

export function speech(s: Seat, locale: Locale = 'zh-CN') {
  const talk = messages[locale].talk
  const key = status(s)
  if (key === 'idle' || key === 'paused') return ''
  if (key === 'blocked') return talk.waiting
  if (key !== 'thinking' || locale === 'en') return talk[key]
  const task = s.title
    .replace(
      /^(?:独立)?(?:只读)?(?:代码)?(?:评审|复审|审阅|盘点|调研|分析|排查|测试|验收|拍摄)[：:]\s*/,
      ''
    )
    .trim()
  if (!task || task === s.branch || task === s.project) return talk.thinking
  const chars = Array.from(task)
  if (chars.length <= 10) return task
  const prefix = chars.slice(0, 9).join('')
  const short = /[a-z0-9]/i.test(chars[9]) ? prefix.replace(/[a-z0-9_-]+$/i, '').trimEnd() : prefix
  return (short || prefix) + '…'
}
export function focusMessage(ok: boolean, terminal: boolean, locale: Locale = 'zh-CN') {
  const t = messages[locale]
  return ok ? (terminal ? t.focused : t.jumped) : (terminal ? t.noTerminal : t.noTarget)
}

export function status(s: Seat) {
  if (s.needs?.length) return 'waiting'
  if (s.state === 'working') return s.role === 'Bot' && s.action === 'thinking' ? 'working' : s.action
  return s.state === 'completed' ? 'done' : s.state
}

export function caption(s: Seat, compact: boolean, locale: Locale = 'zh-CN') {
  const role = identity(s, locale)
  const label = s.role === 'Bot' || !s.model ? role : role + (compact ? ' ' : ' · ') + badge(s)
  return { label, pill: status(s) } as const
}
