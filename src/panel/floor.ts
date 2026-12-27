import { messages, type Locale } from '../shared/i18n'
import type { Studio, Seat } from '../shared/protocol'
import { beamFrame, type Beam } from '../pixel/beam'
import { assign } from '../pixel/characters'
import {
  deskCell,
  deskStride,
  floorSize,
  hallFrame,
  hallHeight,
  hallStride,
  pixelScale,
  projectColumns,
  wallHeight
} from '../pixel/layout'
import { painter, tint } from '../pixel/painter'
import { createScene, type DeskSpot, type SceneLayout } from '../pixel/scene'
import { assignThemes, station } from '../pixel/scenery'
import { caption, speech, toSprite, urgent } from './presentation'
import type { Room } from './rooms'
import { preservePanel } from './scroll'
import { deskTooltip } from './tooltip'
import { transitions } from './transitions'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, parent: ParentNode, text = '') {
  const el = document.createElement(tag)
  el.textContent = text
  parent.append(el)
  return el
}

function surface(parent: HTMLElement, w: number, h: number) {
  const canvas = parent.querySelector<HTMLCanvasElement>(':scope > canvas') ?? node('canvas', parent)
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  canvas.style.width = w * pixelScale + 'px'
  canvas.style.height = h * pixelScale + 'px'
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  return painter(ctx)
}

// 在成员或项目增删时仅移动发生变化的按钮，保留其他工位的焦点。
function buttons(parent: HTMLElement, keys: string[]) {
  const existing = Array.from(parent.querySelectorAll<HTMLButtonElement>(':scope > button'))
  const old = new Map(existing.map((b) => [b.dataset.key!, b]))
  const remaining = new Set(keys)
  for (const [key, btn] of old) if (!remaining.has(key)) btn.remove()
  let cursor: Element | null = parent.querySelector(':scope > button, :scope > .aisle')
  return keys.map((key) => {
    const btn = old.get(key) ?? document.createElement('button')
    btn.dataset.key = key
    if (btn !== cursor) parent.insertBefore(btn, cursor)
    cursor = btn.nextElementSibling
    return btn
  })
}

export function floor(root: HTMLElement, choose: (seat: Seat) => void) {
  const tooltip = deskTooltip(root)
  let selected: string | undefined,
    collapsed = false
  // 固定各分区骨架，测量地板时始终保留旧画布占位。
  const skeleton = document.createDocumentFragment()
  const title = node('div', skeleton)
  title.className = 'tier'
  const desksHeading = node('strong', title)
  const countLabel = node('span', title)
  const wall = node('div', skeleton)
  wall.className = 'wall'
  const lobby = node('div', skeleton)
  lobby.className = 'grid'
  const toggle = node('button', skeleton)
  toggle.className = 'tier'
  const roomsHeading = node('strong', toggle)
  const selectedName = node('small', toggle)
  const toggleLabel = node('span', toggle)
  const stations = node('div', skeleton)
  stations.className = 'stations'
  const bar = node('div', skeleton)
  bar.className = 'roomTitle'
  const label = node('strong', bar)
  const terminalLabel = node('span', bar)
  const backdropHost = node('div', skeleton)
  const office = node('div', skeleton)
  office.className = 'grid'
  let readingRoom: string | undefined
  const motion = transitions()
  const scene = createScene()
  let sceneKey: string | undefined
  let relayout: () => void
  let updates: ((now: number) => void)[] = []
  function resetScene() {
    scene.reset()
    sceneKey = undefined
    updates = []
  }
  function draw() {
    const now = performance.now()
    if (motion.expired(now)) {
      relayout()
      return
    }
    for (const updateFrame of updates) updateFrame(now)
    scene.draw(now)
  }
  office.addEventListener('click', (event) => {
    const canvas = event.target
    if (!(canvas instanceof HTMLCanvasElement) || canvas.parentElement !== office) return
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) * canvas.width / rect.width
    const y = (event.clientY - rect.top) * canvas.height / rect.height
    if (scene.pet(x, y)) draw()
  })
  function layout(state: Studio, query: string, locale: Locale) {
    preservePanel(() => update(state, query, locale))
    tooltip.refresh(state, locale)
  }
  function update(state: Studio, query: string, locale: Locale) {
    const t = messages[locale]
    desksHeading.textContent = t.desks
    roomsHeading.textContent = t.rooms
    terminalLabel.textContent = t.terminal
    const width = Math.floor(root.clientWidth / pixelScale)
    if (!width) return
    const { bots, rooms, current, highlighted } = motion.project(
      state,
      // 在用户向下阅读期间，后台活跃度变化不应抢走当前房间。
      selected ?? (window.scrollY > 0 ? readingRoom : undefined),
      query,
      document.hidden,
      performance.now(),
      projectColumns(innerWidth),
      width
    )
    if (document.hidden) {
      resetScene()
      return
    }
    if (sceneKey !== current?.key) resetScene()
    sceneKey = current?.key
    if (!query.trim()) readingRoom = current?.key
    // 首次挂载只替换加载提示，后续刷新复用同一批分区。
    if (skeleton.childElementCount) root.replaceChildren(skeleton)
    relayout = () => layout(state, query, locale)
    // 仅记录手动选站。搜索暂时隐藏站点时保留选择，真正离座后恢复自动选站。
    if (selected && !query.trim() && !rooms.some((room) => room.key === selected)) selected = undefined
    updates = []
    const wallTime = Date.now()
    const botButtons = new Map<string, HTMLButtonElement>()
    function grid(rows: Seat[], room?: Room) {
      const hall = !room
      const cols = hall ? (innerWidth >= 520 ? 4 : 2) : projectColumns(innerWidth)
      const stride = hall ? hallStride : deskStride
      const base = hall ? lobby : office
      const count = hall ? Math.ceil(rows.length / cols) : motion.rowCount()
      const available = innerHeight - base.getBoundingClientRect().top - window.scrollY
      const size = floorSize(count, available, width)
      const height = hall ? hallHeight(count) : size.height
      const art = surface(base, width, height)
      const sprites = rows.map((s) => toSprite(s, wallTime))
      const looks = hall ? assign(sprites) : rows.map((s) => motion.look(s.id))
      const desks = buttons(
        base,
        rows.map((s) => s.id)
      )
      const moving: { spot: DeskSpot; fx: Beam; info: HTMLElement; talk: HTMLElement }[] = []
      const spots = rows.map((s, i): DeskSpot => {
        const sprite = sprites[i]
        const slot = hall ? undefined : motion.slots.get(s.id)
        const row = slot?.row ?? Math.floor(i / cols)
        const column = slot?.column ?? i % cols
        const n = slot?.columns ?? Math.min(cols, rows.length - row * cols)
        const { x, span, left, compact } = deskCell(width, n, column, hall)
        const y = row * stride + (hall ? 27 : 39)
        const btn = desks[i]
        btn.style.opacity = ''
        btn.className = 'desk' + (hall ? '' : ' staff') + (highlighted.has(s.id) ? ' lit' : '')
        if (compact) btn.classList.add('compact')
        btn.style.left = left + 'px'
        btn.style.top = (hall ? row * stride * pixelScale + hallFrame.top : y * pixelScale - 56) + 'px'
        btn.style.width = span + 'px'
        if (hall) btn.style.height = hallFrame.height + 'px'
        const fx = hall ? undefined : motion.effects.get(s.id)
        const leaving = fx?.kind === 'depart'
        btn.disabled = leaving
        btn.classList.toggle('depart', leaving)
        btn.onclick = leaving ? null : () => choose(s)
        if (hall) botButtons.set(s.id, btn)
        const phrase = leaving ? (s.state === 'failed' ? t.offline : t.leaving) : speech(s, locale)
        const talk = btn.querySelector<HTMLSpanElement>('.talk') ?? node('span', btn)
        talk.hidden = !phrase
        talk.className = 'talk'
        talk.style.opacity = ''
        const color = tint(sprite)
        talk.style.borderColor = leaving ? '' : color
        if (sprite.needsCount) talk.classList.add('alert')
        else if (talk.textContent !== phrase) talk.textContent = phrase
        // 即使没有新快照，等待中的提醒也要在超过一分钟时同步升级。
        if (sprite.needsCount || s.state === 'waiting' || s.state === 'blocked')
          updates.push(() => {
            sprite.urgent = urgent(s, Date.now())
            if (!sprite.needsCount) return
            const text = (sprite.urgent ? '!!' : '!') + ' ' + t.needs + ' ×' + sprite.needsCount
            if (talk.textContent !== text) talk.textContent = text
          })
        const info = btn.querySelector('div') ?? node('div', btn)
        info.style.opacity = ''
        info.className = hall ? 'botLabel' : 'staffLabel'
        const { label, pill } = caption(s, compact, locale)
        const name = info.querySelector('span') ?? node('span', info)
        name.textContent = hall
          ? s.name
          : label + (s.branch && s.branch !== room?.branch ? ' ⎇ ' + s.branch : '')
        const badge = info.querySelector('b') ?? node('b', info)
        badge.textContent = pill
        badge.style.background = color
        const spot: DeskSpot = {
          id: s.id,
          x,
          y,
          row,
          column,
          linked: motion.linked(s),
          sprite,
          look: looks[i]
        }
        if (leaving) moving.push({ spot, fx, info, talk })
        else if (fx)
          updates.push((now) => {
            spot.motion = beamFrame(fx, now)
            btn.style.opacity = String(spot.motion.opacity)
          })
        return spot
      })
      const grid = { art, height, columns: cols, spots, loungeY: hall ? undefined : size.lounge }
      if (hall) return grid
      // 前景与地板同时定尺寸。动画切换只清画布，不再挂卸节点或修改样式。
      const overlay = base.querySelector<HTMLElement>('.aisle') ?? node('div', base)
      overlay.className = 'aisle'
      const front = surface(overlay, width, height)
      overlay.querySelectorAll('span').forEach((el) => el.remove())
      for (const { spot, fx, info, talk } of moving) {
        const bubble = node('span', overlay, t.moving)
        bubble.className = 'talk'
        bubble.style.top = (spot.y - 14) * pixelScale + 'px'
        updates.push((now) => {
          const frame = beamFrame(fx, now)
          spot.motion = frame
          info.style.opacity = String(frame.opacity)
          talk.style.opacity = String(frame.opacity)
          bubble.hidden = !frame.crew
          if (frame.crew) bubble.style.left = frame.bubbleX * pixelScale + 'px'
        })
      }
      return { ...grid, front }
    }
    const mapping = assignThemes(rooms.map((r) => r.name))
    const theme = mapping.get(current?.name) ?? 'board'
    const roomColor = station(theme, 0).accent
    countLabel.textContent = t.resident + ' · ' + bots.length
    const layers: SceneLayout = { width, wall: surface(wall, width, wallHeight), thumbnails: [] }
    lobby.hidden = !bots.length
    if (bots.length) layers.lobby = grid(bots)
    stations.hidden = collapsed || !current
    bar.hidden = backdropHost.hidden = office.hidden = !current
    selectedName.hidden = !collapsed || !current
    toggle.disabled = !current
    if (!current) {
      toggleLabel.textContent = query ? t.noMatch : t.empty
      toggle.removeAttribute('aria-expanded')
      toggle.onclick = null
      scene.layout(layers)
      draw()
      return
    }
    selectedName.textContent = current.name || t.workspace
    toggleLabel.textContent = collapsed ? t.show : t.hide
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.onclick = () => {
      collapsed = !collapsed
      layout(state, query, locale)
    }
    if (!collapsed) {
      const stops = buttons(
        stations,
        rooms.map((r) => r.key)
      )
      rooms.forEach((room, index) => {
        const style = mapping.get(room.name)!
        const mark = station(style, room.needs)
        const stop = stops[index]
        stop.className =
          'stop' + (current.key === room.key ? ' chosen' : '') + (mark.alert ? ' attention' : '')
        stop.style.setProperty('--accent', mark.accent)
        stop.onclick = () => {
          if (current.key !== room.key) motion.reset()
          selected = room.key
          layout(state, query, locale)
        }
        layers.thumbnails.push({
          art: surface(stop, 25, 20),
          theme: style,
          sprites: room.members.slice(0, 3).map((s) => toSprite(s, wallTime))
        })
        const body = stop.querySelector('div') ?? node('div', stop)
        const name = body.querySelector('strong') ?? node('strong', body)
        name.textContent = room.name || t.workspace
        const summary = body.querySelector('small') ?? node('small', body)
        summary.textContent = [
          room.members.length + (room.members.length === 1 ? ' worker' : ' workers'),
          room.branch && '⎇ ' + room.branch,
          room.owners.map((b) => b.name).join('/') || t.terminal
        ]
          .filter(Boolean)
          .join(' · ')
        const tags = body.querySelector('div') ?? node('div', body)
        const stats = [
          [room.blocked, 'needs you', '#ff83a4'],
          [room.waiting, 'waiting', '#ff83a4'],
          [room.failed, 'failed', '#ff83a4'],
          [room.working, 'working', '#7adeff'],
          [room.done, 'done', '#81ebc5']
        ] as const
        stats.forEach(([n, word, color], i) => {
          const tag = (tags.children[i] as HTMLElement | undefined) ?? node('b', tags)
          tag.hidden = !n
          tag.textContent = n + ' ' + word
          tag.style.background = color
        })
      })
    }
    label.textContent = (current.name || t.workspace) + (current.branch ? '  ⎇ ' + current.branch : '')
    label.title = label.textContent || ''
    label.style.borderColor = roomColor
    terminalLabel.hidden = !!current.owners.length
    const signals = buttons(
      bar,
      current.owners.map((b) => b.id)
    )
    current.owners.forEach((owner, i) => {
      const signal = signals[i]
      signal.textContent = '◉ ' + t.dispatch(owner.name)
      signal.style.color = roomColor
      signal.onclick = () => {
        const bot = botButtons.get(owner.id)
        bot?.classList.add('lit')
        setTimeout(() => bot?.classList.remove('lit'), 1500)
        choose(owner)
      }
    })
    layers.project = {
      backdrop: surface(backdropHost, width, wallHeight),
      theme,
      grid: grid(current.members, current)
    }
    scene.layout(layers)
    draw()
  }
  return {
    layout,
    draw,
    refreshTip: tooltip.refresh,
    hide() {
      tooltip.hide()
      motion.reset()
      resetScene()
    }
  }
}
