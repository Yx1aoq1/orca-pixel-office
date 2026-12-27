import type { CatFrame } from './cat'
import type { Box } from './characters'

const black = '#0c0e19', charcoal = '#2c3043', yellow = '#ffdf66', pink = '#ff92b7'
const glyphs = {
  heart: ['01010', '11111', '11111', '01110', '00100'],
  z: ['111', '010', '111'],
  Z: ['11111', '00010', '00100', '01000', '11111'],
  '?': ['111', '001', '011', '000', '010'],
  '!': ['1', '1', '1', '0', '1'],
  note: ['0011', '0010', '0010', '1110', '1100'],
  star: ['00100', '00100', '11111', '00100', '00100'],
  'asdf;;': ['00000011001001000000000', '11001110001011100100010', '01101000111001000000000',
    '10100100101001000100010', '11101100111001001000100']
}

// 工位中心为原点，朝猫的一侧为正。木杆和细绳分别取样二次曲线，收杆时先提起羽毛。
function drawWand(box: Box, frame: CatFrame, wrist: number, swing: number) {
  const { direction, wand } = frame
  const { x, y } = frame.wandBase!
  const reach = Math.abs(frame.x - x)
  const px: Box = (dx, dy, w, h, color) =>
    box(x - direction * Math.round(dx) - (direction > 0 ? w - 1 : 0), y + Math.round(dy), w, h, color)
  function curve(ax: number, ay: number, cx: number, cy: number, bx: number, by: number, color: string) {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, u = 1 - t
      px(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, 1, 1, color)
    }
  }
  const grip = -8 + Math.round(wrist)
  px(5, -6, 2, 2, '#dce6f7')
  px(7, grip + 1, 2, -grip - 6, '#dce6f7')
  px(8, grip, 3, 2, '#fff4e2')
  px(10, grip - 1, 3, 2, '#a86941')
  const tipX = 12 + (reach - 12 + wrist) * wand
  const raised = frame.y - y - 25 + wrist * 2
  const tipY = (grip - 1) * (1 - wand) + raised * wand
  curve(12, grip - 1, (12 + tipX) / 2, tipY - 5 * wand, tipX, tipY, '#e3aa69')
  if (wand < 0.2) return
  const fx = tipX + (swing - wrist) * wand
  const fy = tipY + 11 * wand
  curve(tipX, tipY, tipX, tipY + 5 * wand, fx, fy - 2, '#99aac8')
  px(fx, fy - 2, 2, 2, '#f9cc53')
  px(fx, fy - 2, 1, 1, '#fff2be')
  px(fx - 2, fy, 4, 2, '#ef74ac')
  px(fx - 1, fy + 2, 3, 1, '#ffbed6')
  px(fx + Math.sign(swing), fy + 3, 1, 1, '#ffd7e2')
}

// 原点是两爪之间的着地点。只统计实体像素，阴影、浮字、星尘不参与点按。
export function drawCat(box: Box, frame: CatFrame) {
  const { pose, time, direction: d, progress, z, purr } = frame
  const x = Math.round(frame.x)
  const ground = Math.round(frame.y)
  const y = Math.round(frame.y - z)
  let left = x, right = x, top = y, bottom = y
  const fur: Box = (dx, dy, w, h, color) => {
    const a = x + (d > 0 ? dx : 1 - dx - w), b = y + dy
    left = Math.min(left, a)
    right = Math.max(right, a + w)
    top = Math.min(top, b)
    bottom = Math.max(bottom, b + h)
    box(a, b, w, h, color)
  }
  function mark(name: keyof typeof glyphs, dx: number, dy: number, color: string) {
    glyphs[name].forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === '1') box(x + dx + i, y + dy + j, 1, 1, color)
    })
  }
  function bun(cx: number, cy: number, width: number, height: number) {
    fur(cx + 1, cy, width - 2, height, black)
    fur(cx, cy + 1, width, height - 2, black)
    fur(cx + 2, cy, width - 4, 1, charcoal)
  }
  function paw(cx: number, cy: number) {
    fur(cx - 1, cy - 2, 3, 2, black)
    fur(cx, cy, 2, 1, black)
    fur(cx - 1, cy - 2, 2, 1, charcoal)
  }
  const asleep = pose === 'sleep' || pose === 'nap'
  const happy = purr > 0 || pose === 'rub' || pose === 'stretch' || pose === 'lick'
  const wide = pose === 'puff' || pose === 'peek' || pose === 'stalk' || pose === 'tease'
  const wave = (rate: number, amplitude = 1) => Math.round(Math.sin(time * rate) * amplitude)
  function head(cx: number, cy: number, glance = 0) {
    const ear = asleep && time % 6.3 < 0.24 ? 1 : 0
    const tilt = pose === 'puff' ? wave(2) : 0
    for (const h of [0, 1]) {
      const a = cx + h * 6
      const b = cy - 2 - (h ? tilt : ear)
      fur(a, b, 2, cy - b + 2, black)
      fur(a + h, b + 1, 1, 1, '#714561')
    }
    bun(cx, cy, 8, 6)
    for (const offset of [2, 5]) {
      const a = cx + offset + glance
      const b = cy + 2 + (offset === 5 ? tilt : 0)
      if (happy) {
        fur(a, b, 2, 1, yellow)
        fur(a, b + 2, 1, 1, pink)
      } else if (asleep || pose === 'groom' || pose === 'eat' || pose === 'drink' || (!wide && time % 4.1 < 0.24))
        fur(a, b + 1, 2, 1, '#777c95')
      else {
        fur(a, b, 2, 2, yellow)
        if (wide) fur(a, b - 1, 2, 1, '#fff3bf')
      }
    }
  }
  const playing = pose === 'tease'
  const sw = (playing ? 4 : 6) - Math.round(z / 4)
  box(x - sw, ground, sw * 2 + 1, playing ? 1 : 2, '#0609174d')
  box(x - sw + 1, ground, sw * 2 - 1, 1, '#080b2066')

  const stride = Math.floor(time * 6.6) % 4
  const walking = pose === 'walk' || pose === 'type'
  const low = pose === 'stalk' || pose === 'crouch' || pose === 'land' || pose === 'spark'
  const flying = pose === 'jump' || pose === 'pounce'
  if (asleep) {
    const breath = wave(2.2) > 0 ? 1 : 0
    bun(-6, -6 - breath, 12, 7 + breath)
    head(-1, -5 - breath)
    fur(-6, -2, 6, 3, black)
    fur(-5, -2, 4, 1, charcoal)
    paw(2, 0)
    const float = (time / 2.3) % 1
    if (float < 0.87)
      mark(pose === 'nap' ? 'note' : float < 0.46 ? 'z' : 'Z',
        Math.round(float * 4), -11 - Math.round(float * 7), pose === 'nap' ? '#ffce93' : '#a7d6ff')
  } else if (pose === 'tease') {
    const wrist = Math.sin(time * 4)
    const swing = Math.round(Math.sin(time * 4 - 0.75) * 2)
    const stand = z > 0 || (frame.wand > 0.7 && wrist > 0.05)
    const rise = stand ? 3 : 0
    fur(-4, -5, 3, 4, black)
    fur(-4, -6, 2, 2, charcoal)
    bun(-3, -6 - rise, 7, 7 + rise)
    paw(-2, 0)
    paw(1, 0)
    const turn = Number(swing < 0)
    head(-4 + turn, -10 - rise, turn - 1)
    if (stand) {
      const reach = wave(12, 2)
      for (const sign of [-1, 1]) {
        const tip = -10 + sign * reach
        fur(sign * 3 - 1, tip, 2, -5 - tip, black)
        paw(sign * 3, tip)
      }
    }
    drawWand(box, frame, wrist, swing)
  } else if (pose === 'eat' || pose === 'drink') {
    const drinking = pose === 'drink'
    const dip = wave(drinking ? 9 : 11)
    const wag = wave(5.5)
    fur(-6, -7, 2, 6, black)
    fur(-6 + wag, -9, 2, 3, black)
    fur(-6 + wag, -9, 2, 1, charcoal)
    bun(-5, -6, 9, 7)
    bun(-5, -7, 6, 6)
    paw(-3, 0)
    paw(3, 0)
    head(2, -5 + dip)
    if (drinking && dip >= 0) fur(7, 1, 1, 1, pink)
    const phase = (time * 1.1) % 1
    if (phase < 0.45) {
      const t = phase / 0.45
      box(x + d * (9 + Math.round(3 * t)), y - 1 - Math.round(12 * t * (1 - t)),
        1, 1, drinking ? '#a7e5ff' : '#ffcf75')
    }
  } else if (pose === 'stretch') {
    const lift = Math.round(Math.sin(progress * Math.PI) * 4)
    fur(-6, -10 - lift, 2, 9 + lift, black)
    fur(-6, -11 - lift, 4, 2, black)
    fur(-4, -11 - lift, 2, 1, charcoal)
    bun(-6, -6 - lift, 8, 7 + lift)
    bun(-1, -4, 10, 5)
    head(2, -6)
    paw(-4, 0)
    paw(9, 0)
  } else if (flying) {
    const reach = progress < 0.5 ? -1 : 0
    fur(-9, -5, 6, 2, black)
    bun(-6, -6, 12, 6)
    head(1, -8 + reach)
    paw(-6, -1 - reach)
    paw(7, reach)
  } else if (low) {
    const wiggle = pose === 'stalk' ? wave(17) : 0
    fur(-8, -3 + wiggle, 5, 2, black)
    bun(-5 + wiggle, -4, 11, 5)
    head(0, -6 + Number(pose === 'land' && progress < 0.6))
    paw(-3, 0)
    paw(4, 0)
    if (pose === 'stalk') mark('star', -29, -5 + wave(8), yellow)
    if (pose === 'spark') {
      for (const dx of [-9, -5, 0, 5, 9])
        box(x + Math.round(dx * progress), y - 3 - Math.round((12 - Math.abs(dx)) * progress),
          1, 1, dx ? yellow : '#fff4d9')
    }
  } else {
    const slim = frame.vertical || pose === 'peek' || pose === 'puff'
    const bob = walking ? -(stride % 2) : pose === 'puff' ? wave(7) : 0
    const sway = pose === 'rub' ? wave(4, 2) : 0
    const wag = wave(walking ? 6 : 2.4, 2)
    if (pose === 'puff') {
      bun(-6, -12 + bob, 5, 11)
      for (const j of [0, 3, 6]) fur(-7, -10 + j + bob, 6, 2, black)
      fur(-6, -10 + bob, 2, 1, charcoal)
      mark('!', -3 * d, -19 + bob, '#ff8d83')
    } else if (slim) {
      fur(-4, -10 + bob, 2, 8, black)
      fur(-4, -11 + bob, 3, 2, charcoal)
    } else {
      fur(sway - 7, -3 + bob, 5, 2, black)
      fur(sway - 8, -7 + bob + wag, 2, 6 - wag, black)
      fur(sway - 9, -8 + bob + wag, 3, 2, black)
      fur(sway - 9, -8 + bob + wag, 2, 1, charcoal)
    }
    const rise = pose === 'peek' ? 3 : 0
    bun(sway - (slim ? 4 : 5), -6 + bob - rise, slim ? 8 : 10, 7 + rise)
    const step = walking ? [1, 0, -1, 0][stride] : 0
    const lift = walking && !purr
    paw(sway - 3 + step, lift && stride === 1 ? -1 : 0)
    paw(sway + 2 - step, lift && stride === 3 ? -1 : 0)
    const nod = pose === 'sniff' ? 2 + wave(6) : pose === 'peek' ? wave(3) : 0
    head(sway + (frame.vertical ? -4 : -2), -10 + bob + nod - rise)
    if (pose === 'peek') {
      paw(4, -6)
      paw(7, -6)
      if (time % 4 < 1) mark('?', -1, -20, yellow)
    } else if (pose === 'groom') {
      paw(5, -6 + wave(6, 2))
      if (wave(6, 2) === 2) fur(4, -5, 1, 1, pink)
    } else if (pose === 'lick') {
      if (Math.floor(time * 5) % 2) fur(2, -5, 2, 2, pink)
      mark('heart', -2, -14 - Math.round((time % 1.2) * 6), pink)
    } else if (pose === 'rub') {
      mark('heart', 5 * d - 2, -14 - Math.floor(time % 1 * 6), pink)
      mark('star', 12 * d - 2, -11 + wave(5), yellow)
    } else if (pose === 'type') {
      mark('star', 6 * d - 2, -5 + bob, stride % 2 ? '#fff4e2' : yellow)
      box(x + 9, y - 14 + bob, 1, 3, '#80dbff')
      box(x + 8, y - 12 + bob, 3, 2, '#80dbff')
      if (time % 3 < 1.8) {
        box(x - 13, y - 22, 27, 8, '#101326')
        box(x + 3, y - 14, 2, 1, '#101326')
        mark('asdf;;', -11, -21, '#fff1bf')
      }
    }
  }
  if (purr > 0) {
    for (let i = 0; i < 3; i++) {
      const t = 1.65 - purr - i * 0.22
      if (t >= 0 && t < 1.2) mark('heart', (i - 1) * (playing ? 2 : 6) - 2, -12 - Math.round(t * 10), pink)
    }
  }
  return { left, right, top, bottom }
}
