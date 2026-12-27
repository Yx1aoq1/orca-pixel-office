export type Locale = 'zh-CN' | 'en'
export type Language = 'auto' | Locale

export function languageSetting(value: unknown): Language {
  return value === 'zh-CN' || value === 'en' ? value : 'auto'
}

// 只看首选语言，避免英文用户因备选列表中包含中文而切到中文。
export function resolveLocale(value: unknown = 'auto', languages: readonly string[] | string = []): Locale {
  const setting = languageSetting(value)
  if (setting !== 'auto') return setting
  const preferred = typeof languages === 'string' ? languages : languages.find(Boolean)
  return preferred && /^zh/i.test(preferred) ? 'zh-CN' : 'en'
}

const en = {
  search: 'Find staff', count: 'Working · Click to refresh', bell: 'Needs you', clear: 'No reminders',
  close: 'Close', jump: 'Open', connecting: 'Connecting to Orca…', partial: 'Incomplete data',
  host: 'Host', cli: 'Bot CLI',
  retry: 'Request failed. Click the count to retry.', opening: 'Opening…', chatOpened: 'Chat opened',
  tasksOpened: 'Tasks opened', workspaceOpened: 'Workspace opened', jumped: 'Opened',
  focused: 'Terminal focused', noChat: 'Chat unavailable', noWorkspace: 'Cannot open workspace',
  noTerminal: 'Terminal unavailable. Refresh and try again.', noTarget: 'Target unavailable. Refresh and try again.',
  desks: 'BOT DESKS', rooms: 'PROJECT ROOMS', resident: 'Resident', terminal: 'Terminal',
  workspace: 'Workspace', noMatch: 'No matches', empty: 'No active projects',
  show: 'Show rooms ▾', hide: 'Hide rooms ▴',
  dispatch: (name: string) => 'by ' + name,
  attention: 'Needs you', needs: 'Needs you', offline: 'Offline ✨', leaving: 'Bye! ✨', moving: 'Moving!',
  coordinator: 'Lead Bot', developer: 'Dev', 评审: 'Review', 复审: 'Recheck', 测试: 'QA', 调研: 'Research',
  task: 'Task · ', source: 'Source · ', chat: 'Chat · ', residentBot: 'Resident Bot', minutes: ' min',
  openChat: 'Open main Bot chat', focus: 'Focus terminal', openWorkspace: 'Open workspace',
  esc: 'Esc close', page: 'PgUp / PgDn',
  status: {
    waiting: 'Waiting', blocked: 'Blocked', working: 'Working', completed: 'Completed', failed: 'Failed',
    idle: 'Idle', paused: 'Paused', done: 'Done', coding: 'Coding', reading: 'Reading', running: 'Running',
    searching: 'Searching', thinking: 'Thinking'
  },
  talk: {
    waiting: 'Needs you', failed: 'Error!', done: 'Done!',
    coding: 'Coding...', reading: 'Reading...', running: 'Running...', searching: 'Searching...',
    working: 'Planning...', thinking: 'Thinking...'
  }
}
const zh: typeof en = {
  search: '搜索成员', count: '工作中 · 点击刷新', bell: '待处理', clear: '暂无待办',
  close: '关闭', jump: '跳转', connecting: '连接 Orca…', partial: '数据不完整',
  host: '宿主', cli: 'Bot 命令行',
  retry: '请求失败，点击计数重试', opening: '正在跳转…', chatOpened: '已打开会话',
  tasksOpened: '已打开事项视图', workspaceOpened: '已打开工作区', jumped: '已跳转',
  focused: '已聚焦终端', noChat: '目标会话已失效', noWorkspace: '无法打开所在工作区',
  noTerminal: '终端不可用，请刷新', noTarget: '无法打开目标，请刷新工位',
  desks: 'Bot 工位', rooms: '项目房间', resident: '常驻工位', terminal: '终端',
  workspace: '工作区', noMatch: '没有匹配项目', empty: '暂无活跃项目派工（待命中）',
  show: '展开站台 ▾', hide: '收起站台 ▴',
  dispatch: (name: string) => name + ' 派工',
  attention: '待拍板', needs: '等你拍板', offline: '下线 ✨', leaving: '收工 ✨', moving: '撤工位~',
  coordinator: '协调 Bot', developer: '开发', 评审: '评审', 复审: '复审', 测试: '测试', 调研: '调研',
  task: '任务　', source: '来源　', chat: '会话　', residentBot: 'Bot 常驻', minutes: ' 分钟',
  openChat: '点击直接打开 Bot 主聊天', focus: '点击聚焦该终端', openWorkspace: '点击打开所在工作区',
  esc: 'Esc 关闭', page: 'PgUp / PgDn 翻页',
  status: {
    waiting: '等待中', blocked: '受阻', working: '工作中', completed: '已完成', failed: '失败',
    idle: '待命', paused: '已暂停', done: '完成', coding: '编码', reading: '阅读', running: '执行',
    searching: '搜索', thinking: '思考'
  },
  talk: {
    waiting: '等你拍板！', failed: '遇到报错！', done: '搞定，歇会儿',
    coding: '改代码中…', reading: '翻看文件…', running: '跑命令中…', searching: '搜索代码中…',
    working: '协调任务中…', thinking: '思考中…'
  }
}
export const messages = { en, 'zh-CN': zh }
