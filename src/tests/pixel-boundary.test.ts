import { assert, test } from 'orca/testing'

const forbiddenTokens = ['document', 'window', 'innerWidth', 'innerHeight', 'orca', 'Seat'] as const

function collectSpecifiers(source: string): string[] {
  const specs: string[] = []
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ]
  for (const re of patterns) {
    for (const match of source.matchAll(re)) specs.push(match[1])
  }
  return specs
}

test('src/pixel/ 仅允许同层或 ../shared 导入且不耦合宿主、DOM 或 Seat', async () => {
  const fs = (await import('node:fs' as string)) as {
    readdirSync(dir: string | URL): string[]
    readFileSync(file: string | URL, encoding: 'utf8'): string
  }
  const pixelDir = new URL('../pixel/', import.meta.url)
  const files = fs.readdirSync(pixelDir).filter((name) => name.endsWith('.ts')).sort()
  assert.equal(files.length > 0, true)

  const forbiddenRe = new RegExp(`\\b(${forbiddenTokens.join('|')})\\b`)
  for (const file of files) {
    const content = fs.readFileSync(new URL(file, pixelDir), 'utf8')
    for (const spec of collectSpecifiers(content)) {
      const allowedPrefix = spec.startsWith('./') || spec.startsWith('../shared/')
      assert.equal(allowedPrefix, true, `${file} 存在越界导入: ${spec}`)
      assert.equal(
        /(?:^|\/)index(?:\.ts)?$/.test(spec) || spec === '.' || spec === '..',
        false,
        `${file} 禁止目录级或 index 导入: ${spec}`
      )
    }
    const hit = content.match(forbiddenRe)
    assert.equal(hit, null, `${file} 存在禁止耦合标识: ${hit?.[0]}`)
  }
})
