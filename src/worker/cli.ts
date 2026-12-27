import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import { posix, win32 } from 'node:path'
import { env, platform } from 'node:process'

export type ReadCli = <T>(args: string[]) => Promise<T | undefined>

function isExecutable(file: string) {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

// 宿主启动早于登录环境就绪时，PATH 可能还不包含随应用安装的 CLI。
export function resolveCli(environment = env, os = platform, executable = isExecutable) {
  const command = environment.ORCA_CLI_COMMAND?.trim()
  if (command) return command
  const root = environment.ORCA_APP_RESOURCES_PATH
  const path = os === 'win32' ? win32 : posix
  if (root && path.isAbsolute(root)) {
    const names = os === 'win32' ? ['orca.exe', 'orca.cmd', 'orca'] : ['orca']
    for (const name of names) {
      const file = path.join(root, 'bin', name)
      if (executable(file)) return file
    }
  }
  return 'orca'
}

// 只允许固定的命令类别进入日志，禁止拼接选择器、路径或错误正文。
const commands = [
  'bot list', 'bot work list', 'bot item list', 'bot chats open', 'bot chats',
  'orchestration worker-show', 'orchestration worker-read', 'orchestration task-list',
  'orchestration brief'
]
export function cliCategory(args: string[]) {
  return commands.find((name) => name.split(' ').every((part, i) => args[i] === part)) ?? 'cli'
}

export function cli<T>(
  args: string[],
  file = resolveCli(),
  signal?: AbortSignal,
  report?: (code: string | number, bytes: number) => void
): Promise<T | undefined> {
  function fail(code: string | number, out = '') {
    if (!signal?.aborted) report?.(code, Buffer.byteLength(out))
    return undefined
  }
  return new Promise<T | undefined>((resolve) => {
    let argv = [...args, '--json']
    const batch = platform === 'win32' && /\.cmd$/i.test(file)
    if (batch) {
      // cmd 脚本不能直接 execFile。逐项加引号，拒绝可打断引用或触发变量展开的输入。
      const parts = [file, ...argv]
      if (parts.some((part) => /["%\r\n]/.test(part))) return resolve(fail('EINVAL'))
      file = env.ComSpec || 'cmd.exe'
      argv = ['/d', '/v:off', '/s', '/c', '""' + parts.join('" "') + '""']
    }
    execFile(
      file,
      argv,
      {
        signal,
        windowsVerbatimArguments: batch,
        timeout: args[1] === 'worker-read' ? 900 : 3000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8'
      },
      (err, out) => {
        let data
        try {
          data = JSON.parse(out)
        } catch {
          if (!err) return resolve(fail('INVALID_JSON', out))
        }
        if (args[1] === 'worker-read' && data?.error?.code === 'source_changed')
          return resolve({ sourceChanged: true } as T)
        if (err) return resolve(fail(err.code ?? (err.killed ? 'ETIMEDOUT' : 'EXEC_FAILED'), out))
        if (!data?.ok || data.result === undefined) return resolve(fail('INVALID_RESPONSE', out))
        resolve(data.result)
      }
    )
  }).catch(() => fail('EXEC_FAILED'))
}
