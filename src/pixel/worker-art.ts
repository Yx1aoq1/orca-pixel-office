import type { Box, Face } from './characters'
import type { WorkerAnim } from './worker-anim'

const sleeve = '#dce6f7', skin = '#fde6c4', gold = '#facc15', blue = '#60a5fa'
const cyan = '#67e8f9', pink = '#f472b6', paper = '#ffffff'
const glyphs = {
  heart: ['01010', '11111', '11111', '01110', '00100'],
  note: ['00110', '00101', '00100', '11100', '11000'],
  z: ['1111', '0010', '0100', '1111'],
  '!': ['11', '11', '11', '00', '11'],
  '?': ['1110', '0001', '0110', '0000', '0100']
}

// 在 [a,b] 之间从 0 过渡到 1，保持至 c，再于 d 回到 0。
function hold(p: number, a: number, b: number, c: number, d: number) {
  return Math.max(0, Math.min(1, (p - a) / (b - a), (d - p) / (d - c)))
}

// 先计算同一帧的姿势、屏幕位移和纸堆层数，等桌面就位再绘制手势和道具。
export function workerArt(box: Box, anim: WorkerAnim, bot: boolean, hand: string) {
  const { variant, elapsed, duration } = anim
  if (variant === 'read') return
  const p = elapsed / duration
  const time = elapsed / 1000
  const beat = Math.floor(elapsed / 150) % 2
  const top = bot ? -18 : -20
  const face: Face = {}
  let x = 0, y = 0, chair = 0, shake = 0, layers = 6
  let draw = type
  function glyph(name: keyof typeof glyphs, left: number, row: number, color: string) {
    glyphs[name].forEach((line, j) => {
      for (let i = 0; i < line.length; i++)
        if (line[i] === '1') box(left + i, row + j, 1, 1, color)
    })
  }
  function type() {
    box(-5, 1 + 2 * beat, 3, 2, hand)
    box(2, 3 - 2 * beat, 3, 2, hand)
  }
  function rest() {
    box(-5, 2, 3, 2, hand)
    box(2, 2, 3, 2, hand)
  }
  function note(side: number, phase: number, color: string) {
    const dx = Math.round(Math.sin(phase * 6) + 13 * side)
    glyph('note', dx - 2, -10 - Math.floor(phase * 9), color)
  }
  switch (variant) {
    case 'type': {
      y = Math.round(Math.sin(time * 10) * 0.65)
      draw = () => {
        type()
        const spark = time % 1.6
        if (spark < 0.6) {
          const rise = Math.floor(spark * 7)
          box(-2 + Math.floor(time / 1.6) % 3, 2 - rise, 1, 1, '#93c5fd')
          if (rise) box(3 - rise % 2, 3 - rise, 1, 1, cyan)
        }
      }
      break
    }
    case 'eureka': {
      if (p < 0.5) {
        face.glance = -1
        y = Math.round(2 * p)
        draw = () => {
          box(-5, 2, 3, 2, hand)
          box(3, -1 + y, 2, 5 - y, sleeve)
          box(2, -3 + y, 3, 3, hand)
        }
      } else if (p < 0.69) {
        y = -1
        face.expression = 'wide'
        draw = () => {
          rest()
          box(12, top, 2, 1, '#fef08a')
          box(11, top + 1, 4, 4, gold)
          box(12, top + 2, 1, 2, '#fffac4')
          box(12, top + 5, 2, 2, '#94a3b8')
          for (const dx of [9, 16]) box(dx, top + 2 + beat, 1, 1, '#fde047')
        }
      } else y = beat
      break
    }
    case 'sip': {
      const lift = hold(p, 0.28, 0.42, 0.65, 0.78)
      y = lift === 1 ? -1 : 0
      if (lift === 1) face.expression = 'smile'
      else if (lift) face.glance = 1
      draw = () => {
        const cx = Math.round(11 - lift * 11), cy = Math.round(-lift * 4)
        if (lift) {
          box(-5, 2, 3, 2, hand)
          box(cx + 4, cy + 3, 2, 2, skin)
        } else type()
        box(cx, cy, 5, 5, '#efe4d0')
        box(cx + 5, cy + 1, 2, 2, '#c8b89d')
        box(cx + 1, cy, 3, 1, '#714542')
        box(cx + 2 + beat, cy - 3, 1, 2, '#cbd5e1')
        box(cx + 3 - beat, cy - 5, 1, 1, '#94a3b8')
      }
      break
    }
    case 'headphones': {
      const sway = Math.sin(time * 5.2)
      x = Math.round(sway * 1.2)
      y = Number(Math.abs(sway) > 0.7)
      face.expression = 'smile'
      draw = () => {
        box(x - 5, y + 1, 10, 2, sleeve)
        type()
        const neon = '#38bdf8'
        box(x - 7, y - 15, 14, 1, neon)
        for (const side of [-1, 1]) {
          const ear = x + side * 9
          box(ear - side * 2, y - 14, 1, 2, neon)
          box(ear - side, y - 13, 1, 4, neon)
          box(ear - 1, y - 10, 3, 6, '#1e293b')
          box(ear - 1, y - 9, 3, 4, neon)
          box(ear, y - 8 + beat, 1, 1, pink)
        }
        note(1, time * 1.1 % 1, cyan)
        note(-1, (time * 1.1 + 0.5) % 1, pink)
      }
      break
    }
    case 'alarm': {
      x = Math.floor(time * 6) % 2 ? 1 : -1
      y = bot ? -1 : -2
      face.expression = 'panic'
      draw = () => {
        for (const side of [-1, 1]) {
          const arm = x + 10 * side - 1, wrist = -13 + side * beat
          box(arm, wrist + 2, 2, 4, sleeve)
          box(arm, wrist, 2, 2, skin)
        }
        const blink = Math.floor(time * 4) % 2
        box(12, top, 7, 7, blink ? '#ef4444' : '#b91c1c')
        box(13, top + 1, 5, 5, blink ? '#dc2626' : '#991b1b')
        for (let i = 0; i < 3; i++) {
          box(14 + i, top + 2 + i, 1, 1, paper)
          box(14 + i, top + 4 - i, 1, 1, paper)
        }
        const sp = Math.floor(time * 5) % 3
        box(-17 + sp, -8 - sp * 2, 2, 2, gold)
        box(-13 - sp, -10 + sp, 2, 1, '#f87171')
        box(-19, -10 - sp, 1, 1, '#ef4444')
      }
      break
    }
    case 'slump': {
      const down = hold(p, 0, 0.18, 0.68, 0.85)
      y = Math.round(down * 6)
      face.expression = 'closed'
      draw = () => {
        rest()
        if (down === 1) {
          const row = -14 + Math.round(Math.sin(time * 4))
          for (const dx of [7, 9, 11]) box(dx, row + Number(dx === 9), 1, dx === 11 ? 4 : 5, blue)
        } else if (p > 0.78) {
          const breath = Math.floor((p - 0.78) * 17)
          box(3 + breath, -3 - breath, 3, 1, '#cbd5e1')
          box(5 + breath, -4 - breath, 2, 1, '#cbd5e1')
        }
      }
      break
    }
    case 'tap': {
      const tapping = p > 0.24 && p < 0.72
      const hit = tapping && Math.floor(time * 5) % 2 === 0
      shake = hit ? -1 : 0
      face.glance = -1
      if (tapping) face.expression = 'wide'
      draw = () => {
        if (hit) {
          const edge = bot ? -11 : -8
          box(edge, -4, -edge - 4, 2, sleeve)
          box(edge, -6, 2, 2, sleeve)
          box(edge - 1, -7, 2, 2, skin)
        } else if (tapping) box(-6, -3, 2, 2, skin)
        else box(-5, 2, 3, 2, hand)
        box(2, 2, 3, 2, hand)
        const sweat = -10 + Math.floor(time * 4) % 3
        box(7, sweat, 1, 1, cyan)
        box(7, sweat + 1, 2, 2, blue)
        box(7, sweat + 1, 1, 1, cyan)
        if (Math.floor(time * 2) % 2) glyph('!', 13, -17, '#f87171')
        else glyph('?', 12, -17, gold)
      }
      break
    }
    case 'phone':
    case 'sneak': {
      // 固定查岗节拍，穿插动作多出的时间留给重新刷手机。
      const hiding = variant === 'sneak' && elapsed >= 2700 && elapsed < 4400
      const startled = hiding && elapsed < 3150
      const happy = variant === 'phone' && elapsed >= 2600 && elapsed < 3800
      y = hiding ? (startled ? -1 : 0) : 1
      face.expression = startled ? 'wide' : happy ? 'gleeful' : 'focused'
      if (hiding && !startled) face.glance = elapsed < 3750 ? -1 : 1
      if (!hiding) face.screenLight = 0.28 + Math.sin(time * 8) * 0.08
      draw = () => {
        if (hiding) {
          box(-5, 3, 2, 2, skin)
          box(3, 3, 2, 2, skin)
          if (startled) glyph('!', 12, top, gold)
          return
        }
        // 背壳下缘紧贴键盘上沿，朝内的屏幕只从顶边透光。
        box(-2, -4, 5, 1, 'rgba(186,230,253,0.45)')
        box(-2, -3, 5, 7, '#1e293b')
        box(-1, -2, 3, 5, '#94a3b8')
        box(-1, -2, 3, 1, '#cbd5e1')
        box(-1, -2, 2, 2, '#334155')
        box(-1, -2, 1, 1, '#a6edff')
        box(0, 1, 1, 1, '#64748b')
        box(-4, 0, 2, 2, skin)
        box(3, -(Math.floor(time * 4.5) % 2), 2, 2, skin)
        if (happy) {
          const rise = (elapsed - 2600) / 1200
          glyph('heart', 11, -12 - Math.floor(rise * 7), `rgba(244,114,182,${1 - rise})`)
        }
      }
      break
    }
    case 'swivel': {
      x = Math.round(Math.sin(time * 2.6) * 2)
      chair = Math.round(Math.sin(time * 2.6))
      face.expression = 'smile'
      draw = () => {
        rest()
        note(1, time * 0.75 % 1, '#5eead4')
      }
      break
    }
    case 'stretch': {
      const lift = hold(p, 0.12, 0.29, 0.68, 0.85)
      y = -Math.round(lift * (bot ? 1 : 2))
      face.expression = lift === 1 ? 'yawn' : 'closed'
      draw = () => {
        if (!lift) return rest()
        const wrist = Math.round(1 + (top - 1) * lift)
        for (const side of [-1, 1]) {
          const arm = side * (6 + Math.round(lift * 3)) - 1
          box(arm, wrist + 2, 2, Math.min(6, 2 - wrist), sleeve)
          box(arm, wrist, 2, 2, skin)
        }
      }
      break
    }
    case 'nodoff': {
      const wake = p >= 0.6 && p < 0.8
      y = p < 0.6 ? Math.round(p * 6) : wake ? -1 : 0
      face.expression = wake ? 'wide' : 'closed'
      if (wake) face.glance = Math.floor((p - 0.6) * 16) % 2 ? 1 : -1
      draw = () => {
        rest()
        if (p < 0.6) {
          const drift = time * 0.9 % 1
          glyph('z', 10 + Math.floor(drift * 4), -10 - Math.floor(drift * 9), '#b5bfda')
        } else if (wake) glyph('!', 12, -17, gold)
      }
      break
    }
    case 'compare': {
      const lift = hold(p, 0.12, 0.24, 0.78, 0.9)
      layers = lift ? 5 : 6
      const look = Math.floor((p - 0.24) / 0.135)
      face.glance = lift === 1 && look % 2 === 0 ? -1 : 1
      y = Number(p > 0.7 && p < 0.77)
      draw = () => {
        box(-5, 2, 3, 2, hand)
        const sx = 7 + Math.round(lift * 2), sy = -6 - Math.round(lift * 7)
        if (lift) {
          const h = 2 + Math.round(lift * 5)
          box(sx, sy, 9, h, paper)
          for (let i = 0; i < 3; i++)
            if (1 + 2 * i < h) box(sx + 1, sy + 1 + 2 * i, [6, 7, 5][i], 1, i ? '#94a3b8' : '#64748b')
        }
        const reach = hold(p, 0, 0.12, 0.9, 1)
        const grip = Math.round(2 - reach * 7 - lift * 4)
        const wrist = Math.round(3 + reach * 3 + lift * 2)
        if (reach) box(wrist - 2, grip + 1, 2, 2, sleeve)
        box(wrist, grip, 2, 2, skin)
      }
      break
    }
  }
  return { x, y, chair, face, shake, layers, draw }
}
