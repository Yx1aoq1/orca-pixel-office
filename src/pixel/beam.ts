import type { Box } from './characters'

export type Beam = { kind: 'arrive'; start: number } | ReturnType<typeof departure>
const arriveMs = 700
const scanMs = 400
const vanishMs = 1050
const cartMs = 1150
const liftMs = 260
// 车板左右各比 40 格原桌面宽 3 格。退出时让后勤员及气泡一起出屏。
export const cartHalfWidth = 23
const driverOffset = cartHalfWidth + 6
export function departure(start: number, x: number, width: number) {
  const from = -cartHalfWidth - 3,
    to = width + driverOffset + 19
  const approachMs = Math.round(Math.min(600, Math.max(350, (x - from) * 4.7)))
  const exitMs = Math.round(Math.min(1150, Math.max(650, (to - x) * 7.5)))
  return {
    kind: 'depart' as const,
    start,
    from,
    to,
    x,
    width,
    approachMs,
    exitMs,
    duration: cartMs + approachMs + liftMs + exitMs
  }
}
export function finished(fx: Beam, now: number) {
  return now - fx.start >= (fx.kind === 'depart' ? fx.duration : arriveMs)
}
const clamp = (v: number) => Math.max(0, Math.min(1, v))

export function beamFrame(fx: Beam, now: number) {
  const elapsed = Math.max(0, now - fx.start)
  const depart = fx.kind === 'depart'
  const progress = clamp(elapsed / (depart ? vanishMs : arriveMs))
  const lift = depart ? clamp((elapsed - scanMs) / (vanishMs - scanMs)) : 1 - progress
  const opacity = 1 - Math.round(lift * 8) / 8
  const crew = depart && elapsed >= cartMs && elapsed < fx.duration
  const liftStart = depart ? cartMs + fx.approachMs : Infinity
  const approach = depart ? clamp((elapsed - cartMs) / fx.approachMs) : 0
  const load = clamp((elapsed - liftStart) / liftMs)
  const exit = depart ? clamp((elapsed - liftStart - liftMs) / fx.exitMs) : 0
  const cartX = depart ? Math.round(fx.from + (fx.x - fx.from) * approach + (fx.to - fx.x) * exit) : 0
  const carrying = crew && elapsed >= liftStart
  const deskOpacity = depart ? 1 : opacity
  return {
    depart,
    progress,
    opacity,
    rise: Math.round(lift * 9),
    crew,
    carrying,
    cartX,
    bubbleX: cartX - driverOffset,
    bump: depart && exit > 0 && Math.floor((cartX - fx.x) / 12) % 3 === 1 ? -1 : 0,
    approach,
    load,
    exit,
    deskOpacity
  }
}
export type Motion = ReturnType<typeof beamFrame>
export function shine({ box }: { box: Box }, x: number, y: number, frame: Motion) {
  const { depart, progress } = frame
  const p = depart ? progress : 1 - progress
  if (p <= 0 || p >= 1) return
  // 入座保留原有的反向扫描比例，不随撤场时长一起拉长。
  const scan = depart ? scanMs / vanishMs : 450 / 1400
  const sweep = Math.min(1, p / scan)
  const fade = Math.max(0, (p - scan) / (1 - scan))
  const radius = Math.round(15 - 12 * fade)
  const top = y + 12 - Math.round(32 * sweep)
  const height = y + 13 - top
  const color = (alpha: number) => 'rgba(91,222,255,' + alpha * (1 - fade) + ')'
  box(x - radius, top, radius * 2 + 1, height, color(0.24))
  for (const sign of [-1, 1]) {
    box(x + sign * radius, top, 1, height, color(0.85))
    box(x + sign * (radius - 3), top, 1, height, color(0.45))
  }
  box(x - radius - 1, top, 2 * radius + 3, 2, color(0.94))
  box(x - radius, top, 2 * radius + 1, 1, 'rgba(226,255,255,' + (1 - fade) + ')')
  box(x - radius, y + 12, radius * 2 + 1, 1, color(0.9))
  for (let i = 0; i < 8; i++) {
    const sign = i % 2 ? 1 : -1
    const px = x + sign * Math.round(6 + ((i * 3) % 7) + fade * (6 + (i % 3)))
    const py = y + Math.round(10 - ((i * 7) % 19) - p * 17)
    const c = (i % 3 === 0 ? '#fde047' : '#7dd3fc') + (p > 0.9 ? '80' : 'ff')
    if ((Math.floor(p * 9) + i) % 3 === 0) box(px, py, 2, 2, c)
    else {
      box(px - 1, py, 3, 1, c)
      box(px, py - 1, 1, 3, c)
    }
  }
}
