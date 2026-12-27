import { assert, test } from 'orca/testing'
import { action, activitySource, latest, toolAction } from '../worker/activity'
import { Sessions } from '../worker/roster'

test('D7 文件描述符、只读检索、重定向、包装与 git 工作目录', () => {
  for (const [kind, commands] of Object.entries({
    reading: [
      'cat src/a 2>&1',
      'cat src/a 2>&1 | head -n 5',
      'git log -S apply_patch',
      'git -C /repo diff',
      'git -C /repo status',
      '/bin/zsh -lc "git -C /a -C /b show"',
      'env FOO=1 cd /repo && cat a'
    ],
    searching: [
      'rg "apply_patch" src/',
      'rg "writeFileSync(" src/',
      'git -C /repo grep foo',
      "bash -lc 'cd /repo && grep apply_patch f'",
      "VAR=1 rg 'cat > file'"
    ],
    running: ["python3 - <<'EOF' 2>&1\nprint(1)\nEOF", 'tee --append /tmp/out', 'tee -ai /dev/null'],
    coding: ['tee --append src/a', 'echo hello > src/a', 'rg a | tee -ai result']
  }))
    for (const cmd of commands) assert.equal(toolAction('shell', cmd), kind)
  assert.equal(
    toolAction('exec_command', { cmd: ['/bin/zsh', '-lc', 'git -C /a grep text'] }),
    'searching'
  )
})

test('工具动作归一化', () => {
  for (const tool of ['Edit', 'Write', 'Replace', 'apply_patch']) assert.equal(action(tool), 'coding')
  assert.equal(action('Read'), 'reading')
  for (const tool of ['Grep', 'Search', 'Glob', 'WebFetch']) assert.equal(action(tool), 'searching')
  for (const tool of ['Bash', 'Command', 'Execute']) assert.equal(action(tool), 'running')
  assert.equal(action('Plan'), 'thinking')
})

test('结构化工具名称和图片操作只投影动作及时间', () => {
  const groups = {
    coding:
      'apply_patch edit_file write_file replace_file_content multi_replace_file_content Edit Write MultiEdit NotebookEdit patch edit write',
    running: 'shell run_command exec_command Bash bash terminal command',
    reading: 'read_file view_file view_file_outline view_code_item Read read image-operation',
    searching: 'grep_search find_by_name search_web Grep Glob WebSearch WebFetch search grep glob',
    thinking: 'plan'
  }
  for (const [kind, names] of Object.entries(groups))
    for (const name of names.split(' ')) {
      const block = {
        type: name === 'image-operation' ? name : 'tool-call',
        name,
        state: 'completed',
        input: 'secret',
        output: 'secret',
        command: 'secret'
      }
      const page = {
        transcript: {
          messages: [
            { timestamp: 1, blocks: [{ type: 'tool-call', name: 'other' }] },
            { timestamp: 5, blocks: [block, { type: 'tool-result', output: 'secret' }] },
            { timestamp: 9, blocks: [{ type: 'text', text: 'secret' }] }
          ]
        }
      }
      assert.deepEqual(latest(page), { kind, at: 5 })
    }
})

test('游标推进、来源变更重读、超时降级与二十秒过期', async () => {
  const pages = [
    {
      cursor: 'one',
      transcript: { messages: [{ timestamp: 100, blocks: [{ type: 'tool-call', name: 'shell' }] }] }
    },
    { cursor: 'two', transcript: { messages: [] } },
    { sourceChanged: true },
    {
      cursor: 'new',
      transcript: { messages: [{ timestamp: 200, blocks: [{ type: 'image-operation' }] }] }
    }
  ]
  const calls: string[][] = []
  const feed = activitySource(async <T>(args: string[]) => {
    calls.push(args)
    if (!pages.length) throw Error('timeout')
    return pages.shift() as T
  })
  await feed.update('id')
  await feed.update('id')
  assert.equal(feed.current('id', 101), 'running')
  await feed.update('id')
  assert.deepEqual(
    calls.map((a) => (a.includes('--cursor') ? a.at(-1) : null)),
    [null, 'one', 'two', null]
  )
  assert.equal(feed.current('id', 201), 'reading')
  await feed.update('id')
  assert.equal(feed.current('id', 20201), 'thinking')
  await feed.update('other')
  assert.equal(feed.current('other'), 'thinking')
})

test('worker-read 仅登记消息会话标识，支持编码 ID 与显式字段', async () => {
  const sessions = new Sessions()
  const uuid = '11111111-2222-3333-4444-555555555555'
  const feed = activitySource(
    async <T>() =>
      ({
        transcript: {
          messages: [
            {
              id: 'orca:codex-item%3A' + uuid + '%3Axyz',
              sessionId: 'direct',
              blocks: [{ type: 'text', text: 'private' }]
            }
          ]
        }
      }) as T,
    sessions
  )
  await feed.update('dispatch')
  assert.equal(sessions.has('dispatch', uuid), true)
  assert.equal(sessions.has('dispatch', 'direct'), true)
  assert.equal(sessions.has('dispatch', 'private'), false)
})

test('Shell 命令只投影动作，写入优先，临时文件和空设备除外', () => {
  for (const [kind, commands] of Object.entries({
    coding: [
      "open('src/a','w')",
      "p.write_text('x')",
      "fs.writeFileSync('a',data)",
      'sed -i s/a/b/ src/a',
      'cat >> src/a',
      'rg foo | tee src/a',
      'cat <<EOF > src/a',
      'perl -pi -e x a'
    ],
    searching: [
      'rg alpha | head',
      'git grep file',
      'ls -l',
      'find src',
      'fd a',
      'tree',
      'grep a | tee /tmp/result'
    ],
    reading: [
      'git diff',
      'git show',
      'git log',
      'git status',
      'sed -n 3p src/a',
      'cat src/a >/dev/null',
      'cat src/a >/tmp/report',
      'head file',
      'wc -l a'
    ],
    running: [
      'npm test',
      'orca plugin test .',
      'node script',
      'pytest',
      'cargo check',
      'pnpm test | tee /tmp/a',
      'tsc >/dev/null'
    ]
  }))
    for (const command of commands)
      for (const name of ['shell', 'Bash', 'exec_command', 'run_command']) {
        const block = { name, input: { command }, type: 'tool-call' }
        assert.deepEqual(latest({ transcript: { messages: [{ blocks: [block], timestamp: 123 }] } }), {
          kind,
          at: 123
        })
      }
})
