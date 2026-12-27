import { assert, test } from 'orca/testing'
import type { PluginRequests } from 'orca'
import * as protocol from '../shared/protocol'
import type { Studio } from '../shared/protocol'

test('发布协议无示例数据导出，setView 仅接收可选项目选择', () => {
  const view: Record<keyof PluginRequests['setView']['input'], true> = { selected: true }
  const snapshotHasMode: 'mode' extends keyof Studio ? true : false = false
  assert.deepEqual(Object.keys(view), ['selected'])
  assert.equal(snapshotHasMode, false)
  assert.equal(Object.hasOwn(protocol, 'demo'), false)
})

test('发布文件名及内容不含受禁的真实身份词', async () => {
  const fs = (await import('node:fs' as string)) as {
    readdirSync(dir: URL, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[]
    readFileSync(file: URL, encoding: 'utf8'): string
  }
  // 以 Unicode 码点保存禁用词，检测器自身也包含在发布扫描中。
  const blocked = [
    [0x57, 0x69, 0x6e, 0x6b],
    [0x98de, 0x4e66],
    [0x7814, 0x53d1, 0x534f, 0x8c03],
    [0x7a7a, 0x95f4, 0x7ba1, 0x7406, 0x5927, 0x5e08],
    [0x804a, 0x5929, 0x20, 0x42, 0x6f, 0x74],
    [0x64, 0x65, 0x6c, 0x69, 0x76, 0x65, 0x72, 0x79, 0x2d, 0x72, 0x69, 0x64, 0x65, 0x72, 0x2d, 0x70, 0x69, 0x78, 0x65, 0x6c],
    [0x79, 0x61, 0x6e, 0x78, 0x71],
  ].map((points) => String.fromCodePoint(...points).toLowerCase())

  function scan(dir: URL, prefix = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!prefix && entry.name === '.git') continue
      const path = prefix + entry.name
      const url = new URL(encodeURIComponent(entry.name) + (entry.isDirectory() ? '/' : ''), dir)
      assert.equal(blocked.some((word) => path.toLowerCase().includes(word)), false, path)
      if (entry.isDirectory()) scan(url, path + '/')
      else {
        const text = fs.readFileSync(url, 'utf8').toLowerCase()
        assert.equal(blocked.some((word) => text.includes(word)), false, path)
      }
    }
  }
  scan(new URL('../../', import.meta.url))
})
