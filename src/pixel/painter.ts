import { cartHalfWidth, type Motion } from './beam'
import { assign, character, type Sprite } from './characters'
import { deskHalf, keyboard, wallHeight } from './layout'
import { groupOf, type WorkerAnim } from './worker-anim'
import { workerArt } from './worker-art'

const pink = '#ff6886',
  cyan = '#73dcff',
  mint = '#77eac1',
  gold = '#ffdc8a'
const ink = '#101326',
  white = '#fff4e2',
  steel = '#596787',
  shade = '#343e5a'
export function tint(s: Sprite) {
  if (s.needsCount || ['blocked', 'waiting', 'failed'].includes(s.state)) return pink
  if (s.state === 'completed') return mint
  if (s.state !== 'working') return '#acb6d1'
  return s.action === 'reading'
    ? gold
    : s.action === 'running'
      ? mint
      : s.action === 'searching'
        ? '#c5a4ff'
        : cyan
}

export function painter(ctx: CanvasRenderingContext2D) {
  const box = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c
    ctx.fillRect(Math.round(x), Math.round(y), w, h)
  }
  function line(x: number, y: number, a: number, b: number, c: string) {
    const n = Math.max(Math.abs(a - x), Math.abs(b - y), 1)
    for (let i = 0; i <= n; i++) box(x + ((a - x) * i) / n, y + ((b - y) * i) / n, 1, 1, c)
  }
  function wall(w: number, t: number, now = new Date()) {
    const base = wallHeight - 2
    box(0, 0, w, base, '#292c43')
    // 固定家具和钟面的比例，只有双窗随侧栏宽度延展。
    const span = Math.floor((w - 80) / 2)
    const cx = 17 + span + 10
    for (const x of [17, 38 + span]) {
      box(x - 2, 0, span + 4, 23, ink)
      box(x, 1, span, 20, '#181e39')
      for (let i = 0; i < span; i += 6) box(x + i, 2 + ((i * 7) % 8), 1, 1, '#8895cd')
      if (x === 17) {
        box(x + 4, 3, 6, 5, gold)
        box(x + 5, 2, 4, 7, gold)
        box(x + 3, 2, 5, 5, '#181e39')
      }
      for (let i = 0; i < span; i += 6) {
        const h = 5 + ((i * 5 + x) % 8)
        const width = Math.min(6, span - i)
        box(x + i, 21 - h, width, h, i % 4 ? '#262d4e' : '#30375b')
        for (let j = 0; j < h - 2; j += 3)
          for (let k = 0; k + 2 <= width; k += 3) {
            const n = i * 17 + j * 7 + x + k * 13
            box(
              x + i + k,
              22 - h + j,
              2,
              1,
              (n + Math.floor(t / 12)) % 23 === 1 ? white : n % 5 < 2 ? '#d5b777' : '#414969'
            )
          }
      }
      box(x + Math.floor(span / 2), 0, 2, 23, ink)
      box(x - 1, 10, span + 2, 1, ink)
      box(x - 2, 23, span + 4, 2, '#808bb0')
    }
    const cy = 11
    const halfWidths = [5, 5, 5, 4, 3, 2]
    for (let j = -5; j <= 5; j++) {
      const half = halfWidths[Math.abs(j)]
      box(cx - half, cy + j, half * 2 + 1, 1, '#929ab9')
      if (Math.abs(j) < 5) box(cx - half + 1, cy + j, half * 2 - 1, 1, '#f5f6ff')
    }
    for (const [angle, len] of [
      [((now.getHours() + now.getMinutes() / 60) * Math.PI) / 6, 2],
      [(now.getMinutes() * Math.PI) / 30, 4]
    ])
      line(cx, cy, cx + Math.round(Math.sin(angle) * len), cy - Math.round(Math.cos(angle) * len), ink)
    box(cx, cy, 1, 1, '#f34857')

    box(6, 5, 5, 15, '#477b4e')
    box(7, 4, 3, 2, '#649d62')
    box(3, 9, 3, 7, '#548a54')
    box(11, 11, 3, 6, '#3d7246')
    box(4, 15, 9, 3, '#477b4e')
    box(4, 20, 9, 6, '#926456')
    box(2, 19, 13, 2, '#cd8654')
    const f = w - 39
    box(f, 4, 8, 10, '#80a9d4')
    box(f + 1, 5, 2, 5, '#c1dded')
    box(f - 1, 14, 10, 12, '#b6c0dc')
    box(f - 1, 14, 10, 2, white)
    box(f + 1, 18, 2, 2, '#f27b51')
    box(f + 5, 18, 2, 2, '#488ccb')

    box(w - 28, 1, 26, 24, ink)
    for (let i = 0; i < 3; i++) {
      const y = 3 + i * 7
      box(w - 26, y, 22, 6, '#232940')
      for (let j = 0; j < 5; j++)
        box(
          w - 25 + j * 4,
          y + 1 + (j % 2),
          3,
          1,
          [cyan, pink, gold, mint, '#505877'][(j + i + (j === 1 ? Math.floor(t / 4) : 0)) % 5]
        )
      box(w - 25, y + 4, 9, 1, steel)
    }
    const pot = w - 12
    box(pot, 13, 1, 9, '#42ad85')
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const x = pot + dir * (2 + i),
          y = 18 - i * 4
        box(x - 2, y - 1, 5, 3, i ? '#76e79d' : '#49bd88')
        box(x - 1, y - 2, 3, 1, '#a5f597')
        line(pot, y + 2, x, y, '#5dd998')
      }
    }
    box(pot - 6, 21, 13, 5, '#9da7c8')
    box(pot - 7, 21, 15, 1, white)
    box(pot - 4, 24, 3, 1, gold)
    box(pot + 2, 24, 3, 1, cyan)
    box(0, base, w, 2, '#14172a')
  }
  // 由独立的前景画布裁剪，整排工位共享一条过道。
  function cart(frame: Motion, y: number, t: number) {
    const { load } = frame
    const step = load > 0 && load < 1 ? 0 : t % 2
    ctx.save()
    ctx.translate(frame.cartX, y + 5)
    const edge = cartHalfWidth
    const driver = frame.bubbleX - frame.cartX
    box(driver - 5, 19, edge - driver + 3, 3, '#0b1023db')
    box(-edge + 1, 17, 2 * edge - 2, 3, '#141a2de8')
    box(driver - 4, 21, 10, 1, '#080e20')
    // 车轮在地面滚动，车板、扶手、手套和载荷共享同一格颠簸。
    const deck = 14 + frame.bump
    box(-edge, deck, edge * 2, 3, ink)
    box(1 - edge, deck, 2 * edge - 2, 1, '#eef6ff')
    box(1 - edge, deck + 1, 2 * edge - 2, 1, '#8ea4be')
    box(-edge, deck - 6, 2, 7, '#b6c7dd')
    box(-edge - 4, deck - 7, 6, 2, ink)
    for (const wheel of [-15, 15]) {
      box(wheel - 2, 17, 5, 3, ink)
      box(wheel - 1, 16, 3, 5, ink)
      box(wheel - 1, 17, 3, 3, '#8798b4')
      box(wheel, 18, 1, 1, white)
    }
    // 明黄安全帽、蓝色背带裤和交替迈步的靴子
    ctx.save()
    ctx.translate(driver, step)
    for (const side of [-1, 1]) {
      const foot = side * 2 + (step ? side : 0)
      box(foot - 1, 15, 2, 4, '#24498d')
      box(foot - 1, 18 - (side === 1 ? step : 1 - step), 4, 2, ink)
    }
    box(-4, 7, 8, 9, '#194077')
    box(-4, 8, 8, 4, '#ffe6ab')
    box(-3, 8, 2, 6, '#418fff')
    box(1, 8, 2, 6, '#418fff')
    box(-3, 12, 6, 3, '#3184ff')
    box(-2, 11, 1, 1, gold)
    box(2, 11, 1, 1, gold)
    box(-4, 1, 9, 6, '#e7975c')
    box(-2, 2, 7, 5, '#ffd198')
    box(-4, 2, 2, 3, '#66394a')
    box(0, 3, 1, 2, ink)
    box(3, 3, 1, 2, ink)
    box(2, 6, 2, 1, '#994c40')
    box(-5, -2, 10, 4, '#f7a515')
    box(-4, -3, 8, 4, '#ffda2d')
    box(-1, -4, 2, 5, '#ffef81')
    box(-5, 0, 12, 2, '#ffcd19')
    box(-5, 1, 12, 1, '#d6850c')
    box(-3, 9, 6, 2, '#ffb35c')
    box(2, 8 - step + frame.bump, 3, 3, white)
    box(6, 8 - step + frame.bump, 2, 2, '#d8e8ff')
    ctx.restore()
    if (load > 0 && load < 1) {
      for (let i = 0; i < 3; i++) {
        const dx = [-21, 3, 19][i]
        box(dx, 19 - Math.round(load * 4) + (i % 2), 2, 2, '#c0cce2')
        box(dx + 2, 18 - Math.round(load * 4) + (i % 2), 1, 1, white)
      }
    }
    ctx.restore()
  }
  // 以支架中线为原点，屏幕朝向员工，背壳外侧留一格暗边。
  function monitor(cx: number, t: number, glow?: string) {
    const left = cx - 6
    const onLeft = cx < 0
    const pulse = glow ? Math.sin(t * 0.6) : 0
    if (glow) {
      // 屏光从底座向键盘渐淡。叠乘入座动画的透明度，避免光晕先于桌子出现。
      const spill = onLeft ? cx - 5 : cx - 12
      ctx.save()
      ctx.globalAlpha *= 0.22 + pulse * 0.06
      box(spill, keyboard.top, 17, keyboard.height, glow)
      box(onLeft ? spill : spill + 4, keyboard.top + 1, 13, 2, glow)
      box(onLeft ? left + 1 : left + 3, -6, 8, 1, glow)
      ctx.restore()
    }
    box(cx - 1, 6, 2, 1, '#53617f')
    box(cx - 3, 7, 6, 2, shade)
    box(cx - 2, 7, 4, 1, '#73809e')
    box(onLeft ? left : left + 11, -5, 1, 10, '#242b3b')
    box(left, 5, 12, 1, '#171b2b')
    box(left + Number(onLeft), -5, 11, 10, '#323a56')
    box(left + 1, -5, 10, 1, '#667392')
    box(cx - 1, -1, 2, 2, glow ?? '#515d75')
    if (glow && pulse > 0.5) box(cx - 1, -1, 1, 1, '#f6fbff')
  }
  function desk(
    x: number, y: number, s: Sprite, t: number, look = assign([s])[0],
    motion?: Motion, wandSide = 0, workerAnim?: WorkerAnim
  ) {
    ctx.save()
    ctx.translate(x, y)
    const bot = s.bot
    const hand = !bot && s.family === 'claude' ? '#ff956c' : white
    const leaving = !!motion?.depart
    if (motion?.carrying) {
      // 只平移整套工位。桌脚底沿在 y+16，车板上缘在 y+19。
      ctx.translate(0, Math.round(3 * motion.load - 4 * Math.sin(Math.PI * motion.load)) + motion.bump)
    }
    const alert = !leaving && (!!s.needsCount || ['waiting', 'blocked'].includes(s.state))
    const working = !leaving && s.state === 'working' && !alert
    const phone = workerAnim?.variant === 'phone' || workerAnim?.variant === 'sneak'
    const incompatible = phone ? groupOf(s) !== 'botRest' : bot && workerAnim?.variant === 'sip'
    const anim = motion || alert || wandSide || incompatible ? undefined : workerAnim
    if (anim) t = Math.floor(anim.elapsed / 150)
    const pose = anim && workerArt(box, anim, bot, hand)
    const run = working || (bot && alert),
      read = working && (s.action === 'reading' || (!anim && s.action === 'searching')),
      typing = run && !read
    const glow = working || alert || (!leaving && s.state === 'failed') ? tint(s) : undefined
    const idle = !leaving && !alert && (s.state === 'idle' || s.state === 'paused')
    if (idle) {
      ctx.globalAlpha = 0.65
      ctx.filter = 'saturate(35%)'
    }
    if (motion) ctx.globalAlpha *= motion.deskOpacity
    const beat = t % 2,
      bob = Number(t % 12 < 5),
      edge = bot ? 24 : deskHalf
    box(-edge + 2, 13, edge * 2 - 4, 3, '#171b2d')
    box(-13, 11, 3, 5, ink)
    box(10, 11, 3, 5, ink)
    if (pose?.chair) ctx.translate(pose.chair, 0)
    box(-8, -18, 16, 25, ink)
    box(-11, -16, 22, 24, ink)
    box(-13, -13, 26, 21, ink)
    box(-7, -17, 14, 2, steel)
    box(-10, -15, 20, 21, '#44506e')
    box(-12, -12, 24, 17, shade)
    box(-9, -14, 18, 1, steel)
    for (const i of [-1, 1]) {
      box(i * 14 - 2, -3, 5, 9, ink)
      box(i * 14 - 1, -2, 3, 5, steel)
    }
    if (pose?.chair) ctx.translate(-pose.chair, 0)
    ctx.save()
    if (idle && pose?.face.screenLight) ctx.filter = 'none'
    if (leaving) ctx.globalAlpha *= motion.opacity
    ctx.translate(pose?.x ?? 0, (pose?.y ?? (leaving ? 0 : run ? -beat : bob)) - (motion?.rise ?? 0))
    if (!leaving || motion.opacity > 0) character(box, s, look, t, pose?.face)
    if (wandSide && !leaving && (s.state === 'idle' || s.state === 'completed')) {
      for (const dx of [-5, 3]) box(dx, -4, 2, 1, '#ff92b7')
      box(-2, -3, 1, 1, ink)
      box(1, -3, 1, 1, ink)
      box(-1, -2, 2, 1, ink)
    }
    ctx.restore()
    if (!leaving && !pose) {
      if (alert) {
        box(8, -3, 3, 6, gold)
        box(10, -8 - bob, 3, 7, gold)
        box(10, -10 - bob, 4, 4, white)
        if (!s.needsCount) {
          box(10, -23 - bob, 10, 9, beat ? pink : gold)
          box(14, -14 - bob, 2, 2, pink)
          for (const dx of s.urgent ? [-3, 1] : [-1]) {
            box(dx + 15, -22 - bob, 2, 4, ink)
            box(dx + 15, -17 - bob, 2, 1, ink)
          }
        }
      } else if (run && s.action === 'thinking') {
        for (let i = 0; i < 3; i++)
          box(-5 + i * 4, -21, 2, 2, Math.floor(t / 2) % 3 === i ? white : steel)
      } else if (s.state === 'failed') {
        const c = beat ? '#ff3e65' : '#ff9585'
        ;['...###', '..###.', '.###..', '######', '..###.', '.###..', '.##...', '#.....'].forEach(
          (r, j) =>
            [...r].forEach((p, i) => {
              if (p === '#') box(10 + i, -23 + j, 1, 1, c)
            })
        )
      } else if (s.state === 'completed') {
        line(10, -18, 12, -16, mint)
        line(12, -16, 17, -21, mint)
        line(10, -17, 12, -15, mint)
        line(12, -15, 17, -20, mint)
      } else if (!run) {
        for (let i = 0; i < 2; i++) {
          const a = 10 + i * 5,
            b = -16 - i * 4 - bob
          box(a, b, 4, 1, '#b5bfda')
          line(a + 3, b, a, b + 3, '#b5bfda')
          box(a, b + 3, 4, 1, '#b5bfda')
        }
      }
    }
    box(-edge, 5, edge * 2, 6, steel)
    box(-edge, 5, edge * 2, 2, '#97a4c2')
    box(-edge, 9, edge * 2, 2, '#46516e')
    box(2 - edge, 11, edge * 2 - 4, 3, shade)
    box(1, 12, 7, 1, ink)
    for (const a of [-edge, edge - 2]) box(a, -1, 2, 9, '#b4bdd7')
    if (glow) box(1 - edge, 8, 2 * edge - 2, 1, glow)
    box(keyboard.left, keyboard.top, keyboard.width, keyboard.height, '#c0cce2')
    for (let i = -5; i <= 5; i += 2) box(i, keyboard.top + 1, 1, 1, steel)
    if (!read && pose) {
      // 待机的去色滤镜会抹去手机反光和表情符号的颜色。
      if (idle && phone) {
        ctx.save()
        ctx.globalAlpha = 1
        ctx.filter = 'none'
        pose.draw()
        ctx.restore()
      } else pose.draw()
    }
    // 空闲时仍需用完整背板遮住椅子，只保留入座过渡的淡入。
    ctx.save()
    if (idle) ctx.globalAlpha = motion?.deskOpacity ?? 1
    const flash = anim?.variant === 'alarm' || anim?.variant === 'tap'
    monitor((bot ? -16 : -13) + (pose?.shake ?? 0), flash ? t * 3 : t, glow)
    if (bot && !read) monitor(16, t, glow)
    ctx.restore()
    if (!leaving && !pose)
      for (const i of [-1, 1]) {
        if (i === wandSide) continue
        box(
          4 * i - 2,
          1 + (typing ? 2 * (i === 1 ? beat : 1 - beat) : 1),
          4,
          2,
          hand
        )
      }
    if (read) {
      for (let j = 0; j < (pose?.layers ?? 6); j++) {
        box(6 + (j % 2), 4 - j * 2, 10, 2, '#fff8dc')
        box(7 + (j % 2), 5 - j * 2, 9, 1, '#b8b79f')
      }
      if (pose) pose.draw()
      else line(7, -6, 1 + (t % 6), -8 - (t % 5), white)
      box(-7, 0, 10, 5, white)
      box(-5, 1, 6, 1, steel)
      box(-5, 3, 4, 1, steel)
    } else if (bot && (idle || s.state === 'completed')) {
      // 右屏止于 x=21，杯托在桌沿外侧，含杯柄最远到 x=28。
      box(23, 8, 5, 2, shade)
      box(24, 10, 2, 2, steel)
      box(22, 6, 7, 2, '#8593ae')
      box(23, 5, 5, 1, '#ca9065')
      box(23, 1, 4, 4, white)
      box(27, 2, 2, 2, white)
      box(24, 1, 2, 1, '#714542')
      for (let k = 0; k < 5; k++) box(25 + Math.round(Math.sin((t + k) * 0.8)), -1 - k, 1, 1, '#c4d2e3')
    } else if (!leaving && s.state === 'completed') {
      box(10, 0, 5, 5, white)
      box(15, 1, 2, 3, white)
      box(11, 0, 3, 1, '#714542')
      for (let j = 0; j < 2; j++)
        for (let k = 0; k < 5; k++)
          box(11 + j * 2 + Math.round(Math.sin((t + k) * 0.8)), -2 - k, 1, 1, '#c4d2e3')
    }
    ctx.restore()
  }
  return {
    wall,
    desk,
    box,
    cart,
    clear() {
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    }
  }
}
