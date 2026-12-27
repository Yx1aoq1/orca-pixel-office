import type { Action, Seat, Status } from '../shared/protocol'

export function studioSeats(now: number): Seat[] {
  const bot: Seat = {
    id: 'lead',
    name: '月兔领航员',
    role: 'Bot',
    title: '夜间版本发布',
    model: 'antigravity',
    needs: ['确认发布窗口'],
    waitingSince: now - 90000,
    state: 'working',
    source: 'Home',
    action: 'thinking',
    started: now - 880000
  }
  const jobs: [string, string, string, string, string, Status, Action][] = [
    ['claude-opus-5-5', 'review', 'lantern-lab', 'main', '评审星图登录流程', 'working', 'reading'],
    ['gpt-6.3-astra', 'main', 'lantern-lab', 'main', '实现灯塔切换', 'working', 'coding'],
    ['gemini-4-neon', 'tests', 'lantern-lab', 'main', '运行星图回归测试', 'working', 'running'],
    ['gemini-4-carbon', 'docs', 'orbit-notes', 'main', '复审航线说明', 'completed', 'thinking'],
    ['gpt-6.3-astra', 'auth', 'orbit-notes', 'main', '完善月台布局', 'working', 'coding']
  ]
  return [
    bot,
    ...jobs.map(
      ([model, id, project, branch, title, state, action], i): Seat => ({
        id,
        project,
        owner: bot.id,
        name: project,
        role: 'Worker',
        branch,
        model,
        title,
        state,
        action,
        effort: 'medium',
        started: now - (i + 2) * 93000,
        path: '/workspace/' + project,
        source: bot.name + ' · Home'
      })
    ),
    ...['棉花糖档案员', '星港巡检员', '云梯守望员'].map(
      (name, i): Seat => ({
        id: 'bot' + i,
        name,
        title: name,
        role: 'Bot',
        model: 'antigravity',
        state: i === 0 ? 'working' : 'idle',
        action: i === 0 ? 'reading' : 'thinking',
        source: 'Home'
      })
    )
  ]
}
