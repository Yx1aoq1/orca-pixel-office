import { execFile } from 'node:child_process'
import { env } from 'node:process'

export type ReadCli = <T>(args: string[]) => Promise<T | undefined>

export function cli<T>(
  args: string[],
  file = env.ORCA_CLI_COMMAND || 'orca',
  signal?: AbortSignal
): Promise<T | undefined> {
  return new Promise<T | undefined>((resolve) => {
    execFile(
      file,
      [...args, '--json'],
      {
        signal,
        timeout: args[1] === 'worker-read' ? 900 : 3000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8'
      },
      (err, out) => {
        if (err && !out) return resolve(undefined)
        try {
          const data = JSON.parse(out)
          if (args[1] === 'worker-read' && data.error?.code === 'source_changed')
            return resolve({ sourceChanged: true } as T)
          resolve(!err && data.ok ? data.result : undefined)
        } catch {
          resolve(undefined)
        }
      }
    )
  }).catch(() => undefined)
}
