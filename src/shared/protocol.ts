import type { Language } from './i18n'

export type Status = 'working' | 'blocked' | 'waiting' | 'completed' | 'failed' | 'idle' | 'paused'
export type Action = 'thinking' | 'coding' | 'reading' | 'running' | 'searching'
export type Chat = { id: string; title: string }
export type Seat = {
  id: string
  owner?: string
  specialty?: '评审' | '复审' | '测试' | '调研'
  role: 'Bot' | 'Worker' | 'Agent'
  name: string
  model: string
  effort?: string
  title: string
  source: string
  state: Status
  action: Action
  stateSince?: number
  waitingSince?: number
  sessionId?: string
  started?: number
  finished?: number
  projectId?: string
  chat?: Chat
  items?: { id: string; chat?: Chat }[]
  project?: string
  branch?: string
  path?: string
  workspaceId?: string
  terminalId?: string
  needs?: string[]
}
export type View = { selected?: string }
export type Studio = View & {
  language?: Language
  seats: Seat[]
  warning?: string
  /** 同一 Worker 的请求响应与推送共用递增序号。 */
  revision?: number
  /** 本轮确认离座的成员。预览、降级和事件快照传空数组，旧协议无此字段。 */
  departed?: string[]
}
declare module 'orca' {
  interface PluginRequests {
    getState: { output: Studio }
    refresh: { output: Studio }
    setView: { input: View; output: Studio }
    focusTarget: {
      input: { id: string; terminal: boolean; chat?: boolean; itemId?: string }
      output: boolean | 'chat' | 'tasks'
    }
  }
  interface PluginPanelEvents {
    studio: Studio
  }
}

export function avatar(model: string) {
  const id = model.toLowerCase()
  for (const kind of ['opus', 'sonnet', 'haiku', 'astra', 'sol', 'neon', 'carbon', 'hydrogen'] as const)
    if (id.split(/[- /]/).includes(kind)) return kind
  if (/claude/.test(id)) return 'claude'
  if (/codex|gpt/.test(id)) return 'codex'
  if (/gemini|antigravity/.test(id)) return 'gemini'
  return 'terminal'
}

export function family(model: string) {
  const k = avatar(model)
  if (k === 'astra' || k === 'sol') return 'codex'
  if (k === 'opus' || k === 'sonnet' || k === 'haiku') return 'claude'
  if (k === 'neon' || k === 'carbon' || k === 'hydrogen') return 'gemini'
  return k
}

export type Avatar = ReturnType<typeof avatar>
export type Family = ReturnType<typeof family>

export function active(s: Seat) {
  return s.state === 'working' || s.state === 'blocked' || s.state === 'waiting'
}

export function taskRole(title: string): Seat['specialty'] {
  if (/复审|re-?review|\bre-?check\b/i.test(title)) return '复审'
  if (/评审|审阅|review/i.test(title)) return '评审'
  if (/测试|验收|回归|test/i.test(title)) return '测试'
  if (/调研|盘点|排查|分析|拍摄|查|inspect|research/i.test(title)) return '调研'
}
