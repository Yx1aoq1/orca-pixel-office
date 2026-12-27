// Orca 生成的类型仅含宿主与 DOM，声明本插件使用的 Node 接口。
declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: string[],
    options: {
      signal?: AbortSignal
      timeout: number
      maxBuffer: number
      encoding: 'utf8'
      windowsVerbatimArguments?: boolean
    },
    callback: (error: (Error & { code?: string | number; killed?: boolean }) | null, stdout: string) => void
  ): void
}
declare module 'node:process' {
  export const env: Record<string, string | undefined>
  export const platform: string
}
declare module 'node:fs' {
  export const constants: { X_OK: number }
  export function accessSync(path: string, mode: number): void
  export function statSync(path: string): { isFile(): boolean }
}
declare module 'node:path' {
  export const posix: { isAbsolute(path: string): boolean; join(...paths: string[]): string }
  export const win32: typeof posix
}
declare module 'node:buffer' {
  export const Buffer: { byteLength(value: string): number }
}
