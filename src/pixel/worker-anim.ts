import type { CatFrame } from './cat'
import type { Sprite } from './characters'
import type { DeskSpot } from './scene'

// 每组第一项是常态。翻页沿用原画，只为抽纸安排一段独立动作。
const rest = ['swivel', 'stretch', 'nodoff'] as const
export const workerVariants = {
  work: ['type', 'eureka', 'sip', 'headphones'],
  error: ['alarm', 'slump', 'tap'],
  rest,
  botRest: [...rest, 'phone', 'sneak'],
  reading: ['read', 'compare']
} as const
type Group = keyof typeof workerVariants
export type WorkerVariant = (typeof workerVariants)[Group][number]
/** 工位局部时间，单位毫秒。可直接构造指定动作的关键帧交给画笔。 */
export type WorkerAnim = Readonly<{ variant: WorkerVariant; elapsed: number; duration: number }>

export function groupOf(s: Sprite): Group | undefined {
  if (s.needsCount) return
  if (s.state === 'failed') return 'error'
  if (s.state === 'completed' || s.state === 'idle') return s.bot ? 'botRest' : 'rest'
  if (s.state === 'working') return s.action === 'reading' ? 'reading' : 'work'
}

// 同一个房间种子按成员分流，调整列数、排序或筛掉同事不会消耗其他人的随机数。
function randomFor(id: string, seed: number) {
  let n = Math.floor(seed * 2 ** 32)
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 2 ** 32
  }
}

function rotation(id: string, seed: number) {
  const random = randomFor(id, seed)
  const last: Partial<Record<Group, WorkerVariant>> = {}
  let active: Group | undefined
  let frame: WorkerAnim | undefined
  function next(group: Group, bot: boolean) {
    const [, ...others] = workerVariants[group]
    // 双屏之间没有空间端杯。只有一个穿插动作的翻页组以整段常态作为冷却。
    const choices = others.filter(v => (!bot || v !== 'sip') && (others.length === 1 || v !== last[group]))
    const variant = choices[Math.floor(random() * choices.length)]
    last[group] = variant
    return variant
  }
  // 常态 8–12 秒，穿插 5–8 秒，平均约 61% 时间处于常态。
  const normal = () => 8000 + random() * 4000
  const special = () => 5000 + random() * 3000
  return (group: Group, bot: boolean, dt: number) => {
    const main = workerVariants[group][0]
    if (!frame || active !== group) {
      // 首次加载均匀落在整轮内。业务状态切换先展示新常态，避免频繁读写反复从半途端杯。
      active = group
      const a = normal(), b = special()
      const offset = random() * (frame ? 1800 : a + b)
      frame = offset < a
        ? { variant: main, elapsed: offset, duration: a }
        : { variant: next(group, bot), elapsed: offset - a, duration: b }
    } else {
      const elapsed = frame.elapsed + dt
      if (elapsed < frame.duration) frame = { ...frame, elapsed }
      else {
        const primary = frame.variant !== main
        frame = {
          variant: primary ? main : next(group, bot),
          elapsed: elapsed - frame.duration,
          duration: primary ? normal() : special()
        }
      }
    }
    return frame
  }
}

export function createWorkerAnimations(seed = Math.random()) {
  const rotations = new Map<string, ReturnType<typeof rotation>>()
  const frames = new Map<string, WorkerAnim>()
  let previous: number | undefined
  let spots: DeskSpot[] = []
  return {
    layout(next: DeskSpot[]) {
      spots = next
      const ids = new Set(next.map(s => s.id))
      for (const id of rotations.keys()) if (!ids.has(id)) rotations.delete(id)
      frames.clear()
    },
    advance(now: number, cat?: CatFrame) {
      const dt = Math.min(250, Math.max(0, now - (previous ?? now)))
      previous = now
      frames.clear()
      for (const { id, sprite, motion } of spots) {
        const group = groupOf(sprite)
        if (!group) {
          rotations.delete(id)
          continue
        }
        // 踩键盘的起落也走前景。入座扫描期间沿用原位移，避免叠加抬手穿过气泡。
        if (motion || (cat?.targetId === id &&
          (cat.front || cat.pose === 'type' || cat.pose === 'tease' || cat.pose === 'rub'))) continue
        let step = rotations.get(id)
        if (!step) {
          step = rotation(id, seed)
          rotations.set(id, step)
        }
        frames.set(id, step(group, sprite.bot, dt))
      }
    },
    frame(id: string) {
      return frames.get(id)
    }
  }
}
