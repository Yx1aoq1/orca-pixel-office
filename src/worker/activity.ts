import type { Action } from '../shared/protocol'
import { cli, type ReadCli } from './cli'
import { Sessions } from './roster'

export const actionLifetimeMs = 20000

export function action(tool: string): Action {
  if (/edit|write|replace|patch/i.test(tool)) return 'coding'
  if (/grep|search|glob|web|find_by_name/i.test(tool)) return 'searching'
  if (/read|view_file|view_code_item|image-operation/i.test(tool)) return 'reading'
  if (/bash|command|execute|shell|terminal/i.test(tool)) return 'running'
  return 'thinking'
}

type Page = {
  sessionId?: string
  cursor?: string
  sourceChanged?: boolean
  transcript?: {
    sessionId?: string
    messages?: {
      id?: string
      sessionId?: string
      timestamp?: number
      blocks?: { input?: unknown; type: string; name?: string; state?: string; timestamp?: number }[]
    }[]
  }
}
type Sample = { kind: Action; at: number }

// 只分类，不执行或缓存命令。层层移除 shell、环境变量及工作目录前缀。
function unwrap(value: string) {
  let command = value.trim()
  while (command) {
    const before = command
    command = command.replace(
      /^(?:cd\s+[^;&\n]+(?:&&|;|\n)|env\b(?:\s+-\w+)*|[\w]+=(?:"[^"]*"|'[^']*'|\S+))\s*/,
      ''
    )
    const shell = command.match(/^(?:\S*\/)?(?:zsh|bash|sh)\s+-[a-z]*c\s+([\s\S]+)$/)
    if (shell) command = shell[1].replace(/^(['"])([\s\S]*)\1$/, '$2').trim()
    if (command === before) break
  }
  return command
}
export function toolAction(name: string, input?: unknown): Action {
  if (!/^(shell|run_command|exec_command|bash)$/i.test(name)) return action(name)
  const args = input as { command?: unknown; cmd?: unknown } | undefined
  const raw = args?.command ?? args?.cmd ?? input
  const command = unwrap(Array.isArray(raw) ? raw.join(' ') : typeof raw === 'string' ? raw : '')
  // 引号内的搜索词不属于重定向。只把真实文件目标视为写入。
  const syntax = command.replace(/"[^"\n]*"|'[^'\n]*'/g, (word) =>
    word.slice(1, -1).replace(/[|;>&\s]/g, '_')
  )
  for (const m of syntax.matchAll(
    /(?:^|[;&|\n])\s*(?:tee\s+(?:(?:-[ai]+|--append)\s+)*|(?:cat|echo|printf)\b[^;|\n>]*>>?|[^;|\n]*?<<[^;|\n>]*>>?)\s*([^\s;|<>]+)/gm
  )) {
    if (!/^(?:&\d+$|\/dev\/null$|\/tmp\/)/.test(m[1])) return 'coding'
  }
  const head = syntax.replace(/^git(?:\s+-C\s+\S+)+\s+/, 'git ')
  if (/^(?:rg|grep|ag|find|fd|git\s+grep|ls|tree)\b/.test(head)) return 'searching'
  if (/^(?:sed\s+-n|cat|head|tail|nl|less|wc|stat|git\s+(?:diff|show|status|log))\b/.test(head))
    return 'reading'
  if (
    /\b(?:write_text|write_bytes|writeFileSync|fs\.writeFile)\s*\(|\bopen\s*\([^)]*,\s*(?:mode\s*=\s*)?['"][^'"]*[wa+]|\b(?:sed|perl)\s+-\w*i|\bapply_patch\b/.test(
      command
    )
  )
    return 'coding'
  return 'running'
}

export function latest(page: Page) {
  let latest: Sample | undefined
  for (const message of page.transcript?.messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.type !== 'tool-call' && block.type !== 'image-operation') continue
      const at = block.timestamp ?? message.timestamp
      if (typeof at !== 'number' || (latest && latest.at > at)) continue
      if (block.state === 'cancelled' || block.state === 'canceled') {
        latest = { kind: 'thinking', at }
        continue
      }
      latest = {
        kind: block.type === 'image-operation' ? 'reading' : toolAction(block.name ?? '', block.input),
        at
      }
    }
  }
  return latest
}

export function activitySource(read: ReadCli = cli, sessions = new Sessions()) {
  const samples = new Map<string, { cursor?: string; sample?: Sample }>()
  return {
    prune(ids: Set<string>) {
      for (const id of samples.keys()) if (!ids.has(id)) samples.delete(id)
    },
    current(id: string, now = Date.now()): Action {
      const s = samples.get(id)?.sample
      return s && now - s.at <= actionLifetimeMs ? s.kind : 'thinking'
    },
    async update(id: string) {
      const args = [
        'orchestration',
        'worker-read',
        '--dispatch',
        id,
        '--source',
        'transcript',
        '--limit',
        '6'
      ]
      let prev = samples.get(id)
      try {
        let page = await read<Page>(prev?.cursor ? [...args, '--cursor', prev.cursor] : args)
        if (page?.sourceChanged && prev?.cursor) {
          samples.delete(id)
          prev = undefined
          page = await read<Page>(args)
        }
        if (!page?.transcript) return
        sessions.remember(id, page.sessionId)
        sessions.remember(id, page.transcript.sessionId)
        for (const message of page.transcript.messages ?? []) {
          sessions.remember(id, message.sessionId)
          const match = message.id?.match(
            /codex-item(?:%3A|:)([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:%3A|:)/i
          )
          if (match) sessions.remember(id, match[1])
        }
        const next = latest(page)
        const sample = next && next.at >= (prev?.sample?.at ?? 0) ? next : prev?.sample
        samples.set(id, { cursor: page.cursor, sample })
      } catch {
        /* CLI 暂时不可用时仍按原时间过期。 */
      }
    }
  }
}
