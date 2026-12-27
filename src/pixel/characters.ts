import type { Action, Avatar, Family, Status } from '../shared/protocol'

export type Sprite = {
  id: string
  bot: boolean
  family: Family
  avatar: Avatar
  state: Status
  action: Action
  needsCount: number
  urgent?: boolean
}

export const styles = {
  codex: ['codex-blossom', 'codex-porcelain', 'codex-hoodie', 'codex-glasses'],
  claude: ['claude-ember', 'claude-headset', 'claude-scholar', 'claude-scarf'],
  gemini: ['gemini-spark', 'gemini-visor', 'gemini-astro', 'gemini-hood'],
  bot: ['bot-commander', 'bot-concierge', 'bot-orbit', 'bot-pilot'],
  terminal: ['terminal']
} as const
type Style = (typeof styles)[keyof typeof styles][number]
const preference: Record<string, number> = {
  astra: 0,
  sol: 1,
  opus: 0,
  sonnet: 1,
  haiku: 3,
  neon: 0,
  carbon: 1,
  hydrogen: 3,
  gemini: 2
}

export type Look = { style: Style; round: number }
// 先保留幸存成员的造型，再为新成员分配空余组合，避免补位者继承离场者的脸。
export function assign(sprites: Sprite[], previous: ReadonlyMap<string, Look> = new Map()) {
  const used = new Set<string>()
  const kept = sprites.map((s) => {
    const look = previous.get(s.id)
    if (
      !look ||
      !(styles[s.bot ? 'bot' : s.family] as readonly Style[]).includes(look.style)
    )
      return
    used.add(look.style + look.round)
    return look
  })
  return sprites.map((s, i) => {
    if (kept[i]) return kept[i]
    const f = s.bot ? 'bot' : s.family
    const choices = styles[f]
    let hash = 0
    for (const ch of s.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
    const first = (f === 'bot' ? hash : (preference[s.avatar] ?? hash)) % choices.length
    for (let n = 0; ; n++) {
      const style = choices[(first + n) % choices.length]
      const round = Math.floor(n / choices.length)
      if (used.has(style + round)) continue
      used.add(style + round)
      return { style, round }
    }
  })
}

export type Box = (x: number, y: number, w: number, h: number, c: string) => void
const ink = '#101625',
  snow = '#fffaf0',
  mint = '#71ffce',
  jade = '#10a37f',
  ice = '#a6edff',
  gold = '#ffd16a',
  violet = '#9374ff'
// 六簇卷叶围住白色花芯，明暗交替标出叶片的前后层次。
const petals = [
  '.......hhhh.......',
  '......hggggg......',
  '..hhhhggddgggggg..',
  '.hggggddhhggddggg.',
  'hggddggggggghhdggg',
  'ggdhggwwwwwwggddgg',
  'ggdhgwwwwwwwwggdg.',
  '.gdgwwwwwwwwwwdg..',
  '..hgwwwwwwwwwwggg.',
  '.hgdgwwwwwwwwgdggg',
  'hggdggwwwwwwggdhgg',
  'gggddhgggggggddhgg',
  '.gggddggghhddgggg.',
  '..ggggghhggggggg..',
  '......gggggd......',
  '.......dddd.......'
]

export type Face = {
  expression?: 'panic' | 'wide' | 'smile' | 'closed' | 'yawn' | 'focused' | 'gleeful'
  glance?: number
  screenLight?: number
}

export function character(box: Box, s: Sprite, look: Look, t: number, face?: Face) {
  const { style, round } = look
  const k = s.avatar
  const rest = s.state === 'completed' || s.state === 'idle' || s.state === 'paused'
  const blink = rest || t % 37 === 0
  const expression = face?.expression
  const glance = face?.glance ?? 0
  function rounded(x: number, y: number, w: number, h: number, c: string) {
    box(x + 2, y, w - 4, h, c)
    box(x + 1, y + 1, w - 2, h - 2, c)
    box(x, y + 2, w, h - 4, c)
  }
  function star(x: number, y: number, c: string) {
    box(x - 2, y, 5, 1, c)
    box(x, y - 2, 1, 5, c)
    box(x, y, 1, 1, snow)
  }
  function bow(c: string) {
    box(-4, 0, 3, 3, c)
    box(1, 0, 3, 3, c)
    box(-1, 1, 2, 1, snow)
  }
  function crown() {
    box(-4, -15, 8, 3, gold)
    for (const x of [-4, -1, 2]) box(x, -17, 2, 2, gold)
    box(-1, -14, 2, 1, '#fb7769')
  }
  function headset(c: string) {
    box(-6, -14, 12, 1, c)
    for (const x of [-8, 7]) box(x, -13, 1, 8, c)
    for (const x of [-10, 7]) {
      box(x, -8, 3, 6, ink)
      box(x + 1, -7, 1, 4, c)
    }
    box(4, -2, 5, 1, c)
  }
  function specs(c: string) {
    for (const x of [-7, 1]) {
      box(x + 1, -9, 4, 1, c)
      box(x + 1, -3, 4, 1, c)
      box(x, -8, 1, 5, c)
      box(x + 5, -8, 1, 5, c)
    }
    box(-1, -6, 2, 1, c)
  }
  let eyes = ink
  let visor = false
  if (style === 'codex-blossom' || style === 'codex-glasses') {
    const colors: Record<string, string> =
      style === 'codex-blossom'
        ? { w: snow, g: jade, h: '#53efb4', d: '#006754' }
        : { w: snow, g: '#b5f9e5', h: '#efffff', d: '#499f98' }
    petals.forEach((row, y) =>
      [...row].forEach((p, x) => {
        if (p !== '.') box(x - 9, y - 14, 1, 1, colors[p])
      })
    )
    if (style === 'codex-glasses') {
      specs('#27364b')
      bow('#409695')
    }
  } else if (style.startsWith('claude-')) {
    const orange = style === 'claude-scarf' ? '#ff9958' : '#e58862'
    rounded(-8, -12, 16, 14, '#a85136')
    rounded(-8, -12, 16, 12, orange)
    box(-6, -12, 12, 1, '#f2a885')
    for (const x of [-10, 8]) {
      box(x, -7, 2, 5, '#d97757')
      box(x, -7, 2, 1, '#ffc6a1')
    }
    for (const x of [-6, 4]) box(x, -3, 2, 1, '#d26448')
    if (style === 'claude-headset') {
      headset('#ffb389')
      bow('#603942')
    }
    if (style === 'claude-scholar') {
      specs('#673e34')
      bow(snow)
    }
    if (style === 'claude-scarf') {
      box(-7, -1, 14, 2, snow)
      box(4, 0, 2, 4, snow)
      box(-7, -14, 11, 3, '#703d37')
      box(-3, -12, 12, 2, '#482631')
    }
    if (k === 'opus') crown()
  } else if (style === 'bot-concierge') {
    rounded(-8, -12, 16, 13, '#deb26f')
    rounded(-7, -11, 14, 11, '#fff0d2')
    specs(ink)
    bow('#e04665')
  } else {
    let shell: string = violet
    eyes = mint
    switch (style) {
      case 'codex-porcelain':
        shell = '#f2ffff'
        for (const x of [-5, 4]) {
          box(x, -15, 1, 4, jade)
          box(x - 1, -16, 3, 2, mint)
        }
        for (const x of [-10, 7]) box(x, -8, 3, 6, '#99b2c5')
        break
      case 'codex-hoodie':
        shell = '#182332'
        visor = true
        break
      case 'gemini-spark':
        for (const x of [-8, 5]) {
          box(x, -14, 3, 6, ice)
          box(x + 1, -15, 1, 2, ice)
        }
        star(0, -14, ice)
        break
      case 'gemini-visor':
        shell = '#79859f'
        eyes = ice
        visor = true
        star(0, -13, violet)
        break
      case 'gemini-astro':
        shell = '#bad6ff'
        eyes = '#ab99ff'
        star(5, -15, ice)
        break
      case 'gemini-hood':
        shell = '#5244b3'
        eyes = '#ff92ed'
        break
      case 'bot-pilot':
        shell = '#ee8984'
        eyes = '#fff2c1'
        break
      case 'bot-commander':
        shell = '#495c8b'
        eyes = gold
        break
      case 'bot-orbit':
        shell = '#27b5ca'
        eyes = snow
        star(0, -14, gold)
        break
      case 'terminal':
        shell = '#597be6'
        eyes = ice
        break
    }
    const hood = style.endsWith('hood') || style.endsWith('hoodie')
    if (hood) {
      rounded(-6, -15, 12, 9, shell)
      box(-9, -6, 18, 8, shell)
    }
    if (style === 'gemini-astro') rounded(-10, -13, 20, 15, '#899eca')
    rounded(-8, -12, 16, 14, shell)
    rounded(-6, -10, 12, 10, ink)
    if (style === 'gemini-spark' || style === 'gemini-visor' || style === 'bot-orbit') {
      const c = style === 'gemini-visor' ? ice : mint
      box(-1, -15, 2, 5, c)
      box(-3, -13, 6, 1, c)
      box(-1, -14, 2, 3, snow)
    }
    if (visor) {
      box(-6, -8, 12, 5, '#234451')
      if (!expression && !glance) {
        box(-5, -7, 10, blink ? 1 : 2, eyes)
        box(-5 + (t % 9), -7, 2, 1, snow)
      }
      for (const x of [-8, 6]) box(x, -2, 2, 2, style === 'gemini-visor' ? violet : jade)
    }
    if (style === 'bot-pilot') {
      box(-6, -15, 12, 3, '#a14159')
      box(-8, -12, 16, 2, '#ffba89')
      box(-1, -15, 2, 2, gold)
      bow(ice)
    }
    if (style === 'bot-commander') {
      headset(gold)
      crown()
      bow('#ff7090')
    }
    if (style === 'bot-orbit') {
      headset(ice)
      bow(gold)
    }
    if (style === 'codex-hoodie') {
      box(-2, 0, 4, 2, jade)
      box(-1, -1, 2, 4, mint)
    }
  }
  if (face?.screenLight) {
    box(-5, -7, 10, 5, `rgba(125,211,252,${face.screenLight})`)
    box(-4, -2, 8, 3, `rgba(186,230,253,${face.screenLight * 0.85})`)
  }
  if (expression === 'panic') {
    for (const x of [-4, 3]) {
      box(x, -7, 1, 1, eyes)
      box(x - Math.sign(x), -6, 1, 1, eyes)
      box(x, -5, 1, 1, eyes)
    }
    box(-1, -4, 2, 2, '#ef4444')
  } else if (!visor || expression || glance) {
    for (const x of [-4, 2]) {
      if (expression === 'wide') {
        box(x + glance, -8, 2, 4, eyes)
        box(x + glance, -8, 1, 1, snow)
      } else if (expression === 'gleeful') {
        const center = x < 0 ? -4 : 3
        box(center, -7, 1, 1, eyes)
        box(center - 1, -6, 1, 1, eyes)
        box(center + 1, -6, 1, 1, eyes)
        box(center + Math.sign(center), -5, 1, 1, '#f472b6')
      } else if (expression === 'focused') box(x + glance, -7, 2, 2, eyes)
      else if (expression) box(x, -6, 2, 1, eyes)
      else if (blink) box(x, -5, 3, 1, eyes)
      else if (!glance && (style === 'gemini-astro' || style === 'gemini-hood')) star(x + 1, -6, eyes)
      else box(x + glance, -7, 2, 3, eyes)
    }
  }
  if (expression === 'smile') {
    for (const x of [-5, 3]) box(x, -4, 2, 1, '#f472b6')
    box(-2, -4, 1, 1, eyes)
    box(1, -4, 1, 1, eyes)
    box(-1, -3, 2, 1, eyes)
  } else if (expression === 'yawn') box(-1, -4, 2, 2, '#f472b6')
  else if (rest && !expression) box(-1, -3, 2, 1, eyes)
  if (k === 'astra') star(8, -14, gold)
  if (k === 'sol') box(-1, -12, 2, 2, gold)
  if (round) star(-9, -14, [gold, ice, '#ff87cd', mint][(round - 1) % 4])
}
