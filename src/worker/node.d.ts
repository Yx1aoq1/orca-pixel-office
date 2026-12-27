// Orca 生成的类型仅含宿主与 DOM，声明本插件使用的 Node 接口。
declare module 'node:child_process' {
  export function execFile(
    file: string,
    args: string[],
    options: { signal?: AbortSignal; timeout: number; maxBuffer: number; encoding: 'utf8' },
    callback: (error: Error | null, stdout: string) => void
  ): void
}
declare module 'node:process' {
  export const env: Record<string, string | undefined>
}
